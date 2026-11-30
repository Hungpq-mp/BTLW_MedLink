'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Hospital, MapPin, Navigation } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import type { Emergency, Hospital as HospitalData } from '@/types';
import { decodeVietmapPolyline, loadVietmap, vietmapStyleUrl } from './vietmap';
import type * as VietmapGL from '@vietmap/vietmap-gl-js/dist/vietmap-gl';

export function formatDistance(meters: number | string | null | undefined) {
  if (!Number.isFinite(Number(meters))) return 'Chưa rõ';
  const m = Number(meters);
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

interface EmergencyMapProps {
  emergency: Emergency | null;
  hospitals: HospitalData[];
  selectedHospitalId: number | string | null;
  onSelectHospital?: (hospitalId: string) => void;
}

interface RouteInfo {
  distance: string;
  duration: string;
}

function createMarker(label: string, variant: string) {
  const marker = document.createElement('button');
  marker.type = 'button';
  marker.className = `vietmap-map-marker ${variant}`;
  marker.textContent = label;
  return marker;
}

export default function EmergencyMap({
  emergency,
  hospitals,
  selectedHospitalId,
  onSelectHospital,
}: EmergencyMapProps) {
  const apiKey = (process.env.NEXT_PUBLIC_VIETMAP_TILEMAP_API_KEY || '').trim();
  const mapEl = useRef<HTMLDivElement | null>(null);
  const [mapError, setMapError] = useState('');
  const [routeError, setRouteError] = useState('');
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);

  const targetHospital = hospitals.find(h => String(h.id) === String(selectedHospitalId)) || hospitals[0] || null;

  useEffect(() => {
    if (!apiKey || !emergency || !mapEl.current) return undefined;
    let cancelled = false;
    let mapInstance: VietmapGL.Map | null = null;
    let mapLoaded = false;
    let routeResult: { distance: number; time: number; points: string } | null = null;
    const markers: VietmapGL.Marker[] = [];

    setMapError('');
    setRouteError('');
    setRouteInfo(null);

    const addRoute = () => {
      if (!mapInstance || !mapLoaded || !routeResult || !targetHospital || cancelled) return;
      try {
        const coordinates = decodeVietmapPolyline(routeResult.points);
        if (coordinates.length < 2) throw new Error('Vietmap trả về tuyến đường không hợp lệ.');
        mapInstance.addSource('emergency-route', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates },
          },
        });
        mapInstance.addLayer({
          id: 'emergency-route-line',
          type: 'line',
          source: 'emergency-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#0d686b', 'line-width': 5 },
        });
        mapInstance.fitBounds(
          [
            [Number(emergency.lng), Number(emergency.lat)],
            [Number(targetHospital.lng), Number(targetHospital.lat)],
          ],
          { padding: 55, maxZoom: 14 },
        );
      } catch (error: unknown) {
        setRouteError(getErrorMessage(error));
      }
    };

    loadVietmap()
      .then(maps => {
        if (cancelled || !mapEl.current) return;
        const center: [number, number] = [Number(emergency.lng), Number(emergency.lat)];
        const map = new maps.Map({
          container: mapEl.current,
          style: vietmapStyleUrl(apiKey),
          center,
          zoom: 14,
        });
        mapInstance = map;
        const handleMapError = (event: { error: Error }) => {
          if (!cancelled) setMapError(event.error.message);
        };
        map.style.on('error', handleMapError);
        map.addControl(new maps.NavigationControl(), 'top-right');
        map.on('load', () => {
          if (cancelled) return;
          map.style.off('error', handleMapError);
          mapLoaded = true;
          addRoute();
        });
        map.on('error', handleMapError);

        const sosMarker = createMarker('SOS', 'vietmap-map-marker--sos');
        markers.push(new maps.Marker({ element: sosMarker, anchor: 'bottom' }).setLngLat(center).addTo(map));

        hospitals.forEach((hospital, index) => {
          const lat = Number(hospital.lat);
          const lng = Number(hospital.lng);
          if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) return;
          const active = String(hospital.id) === String(targetHospital?.id);
          const element = createMarker(String(index + 1), `vietmap-map-marker--hospital${active ? ' is-selected' : ''}`);
          element.setAttribute('aria-label', hospital.name);
          element.addEventListener('click', () => onSelectHospital?.(String(hospital.id)));
          markers.push(new maps.Marker({ element, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(map));
        });

        if (targetHospital) {
          api.maps.route({
            lat: center[1],
            lng: center[0],
          }, {
            lat: Number(targetHospital.lat),
            lng: Number(targetHospital.lng),
          })
            .then(result => {
              if (cancelled) return;
              routeResult = result;
              setRouteInfo({
                distance: formatDistance(result.distance),
                duration: `${Math.max(1, Math.round(result.time / 60000))} phút`,
              });
              addRoute();
            })
            .catch((error: unknown) => {
              if (!cancelled) setRouteError(getErrorMessage(error));
            });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setMapError(getErrorMessage(error));
      });

    return () => {
      cancelled = true;
      markers.forEach(marker => marker.remove());
      mapInstance?.remove();
    };
  }, [apiKey, emergency?.id, emergency?.lat, emergency?.lng, targetHospital?.id, targetHospital?.lat, targetHospital?.lng, hospitals, onSelectHospital]);

  if (!emergency) {
    return (
      <div className="map-fallback">
        <MapPin size={22} />
        <b>Chưa có ca cấp cứu nào được chọn</b>
        <p>Chọn một ca từ danh sách bên trái để xem tọa độ và bệnh viện gần nhất từ PostGIS.</p>
      </div>
    );
  }

  return (
    <div className="emergency-map-wrap">
      {apiKey && !mapError ? (
        <>
          <div ref={mapEl} className="vietmap-map-box" />
          {routeInfo && targetHospital && (
            <div className="route-summary">
              <Navigation size={14} />
              <span>
                Tuyến tới <b>{targetHospital.name}</b>: {routeInfo.distance} · {routeInfo.duration}
              </span>
            </div>
          )}
          {routeError && <p className="route-error" role="alert">{routeError}</p>}
        </>
      ) : (
        <div className="map-fallback">
          <MapPin size={22} />
          <b>{mapError || 'Chưa cấu hình Vietmap'}</b>
          <p>
            {mapError
              ? 'Kiểm tra Vietmap GL JS và quyền sử dụng khóa Tilemap.'
              : 'Thêm VITE_VIETMAP_TILEMAP_API_KEY vào frontend/.env và VIETMAP_API_KEY vào backend/.env rồi khởi động lại ứng dụng.'}
          </p>
          <div className="coord-pill">
            Tọa độ SOS: {Number(emergency.lat).toFixed(5)}, {Number(emergency.lng).toFixed(5)}
          </div>
        </div>
      )}

      <div className="nearby-hospitals">
        <div className="nearby-head">
          <b>Bệnh viện gần nhất (PostGIS)</b>
          <span>{hospitals.length} cơ sở</span>
        </div>
        {hospitals.length ? (
          <div className="nearby-list">
            {hospitals.slice(0, 4).map(h => {
              const active = String(h.id) === String(targetHospital?.id);
              return (
                <button
                  type="button"
                  key={h.id}
                  className={'nearby-item ' + (active ? 'is-selected' : '')}
                  onClick={() => onSelectHospital?.(String(h.id))}
                >
                  <Hospital size={15} />
                  <div>
                    <b>{h.name}</b>
                    <small>{h.phone || 'Chưa có SĐT'}</small>
                  </div>
                  <span>{formatDistance(h.distance_m)}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">Chưa tìm thấy bệnh viện nào trong bán kính 50 km.</div>
        )}
      </div>
    </div>
  );
}
