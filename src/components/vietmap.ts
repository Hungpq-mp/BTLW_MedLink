import type * as VietmapGL from '@vietmap/vietmap-gl-js/dist/vietmap-gl';

declare global {
  interface Window {
    vietmapgl?: typeof VietmapGL;
  }
}

let vietmapLoader: Promise<typeof VietmapGL> | null = null;

export function loadVietmap(): Promise<typeof VietmapGL> {
  if (window.vietmapgl) return Promise.resolve(window.vietmapgl);
  if (vietmapLoader) return vietmapLoader;

  vietmapLoader = new Promise<typeof VietmapGL>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/@vietmap/vietmap-gl-js@6.0.1/dist/vietmap-gl.js';
    script.async = true;
    script.dataset.vietmapSdk = 'true';
    script.onload = () => {
      if (window.vietmapgl) resolve(window.vietmapgl);
      else reject(new Error('Không thể khởi tạo Vietmap GL JS.'));
    };
    script.onerror = () => reject(new Error('Không tải được Vietmap GL JS.'));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    vietmapLoader = null;
    throw error;
  });

  return vietmapLoader;
}

export function vietmapStyleUrl(apiKey: string) {
  return `https://maps.vietmap.vn/maps/styles/tm/style.json?apikey=${encodeURIComponent(apiKey)}`;
}

export function decodeVietmapPolyline(encoded: string): [number, number][] {
  const coordinates: [number, number][] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;

  const readDelta = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= encoded.length) throw new Error('Dữ liệu tuyến đường Vietmap không hợp lệ.');
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return (result & 1) ? ~(result >> 1) : result >> 1;
  };

  while (index < encoded.length) {
    latitude += readDelta();
    longitude += readDelta();
    coordinates.push([longitude / 1e5, latitude / 1e5]);
  }

  return coordinates;
}
