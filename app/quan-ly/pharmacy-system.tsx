"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  ArrowRight,
  Bell,
  Boxes,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  Download,
  FileText,
  Filter,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  PackagePlus,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import styles from "./pharmacy-system.module.css";

type Batch = {
  code: string;
  expiry: string;
  onHand: number;
  reserved: number;
  location: string;
  storage: string;
};

type Medicine = {
  id: string;
  name: string;
  code: string;
  form: string;
  unit: string;
  threshold: number;
  batches: Batch[];
};

type Movement = {
  id: string;
  date: string;
  type: "Nhập kho" | "Xuất nội bộ" | "Điều chỉnh";
  medicine: string;
  batch: string;
  delta: number;
  balance: number;
  owner: string;
};

type TransferStatus =
  | "Bản nháp"
  | "Chờ xác nhận cơ sở nhận"
  | "Chờ duyệt cơ sở xuất"
  | "Đã duyệt";

type Transfer = {
  id: string;
  medicineId: string;
  medicine: string;
  batch: string;
  expiry: string;
  quantity: number;
  unit: string;
  from: string;
  to: string;
  status: TransferStatus;
  createdAt: string;
};

const initialMedicines: Medicine[] = [
  {
    id: "TH-001",
    name: "Paracetamol 500 mg",
    code: "TH-001",
    form: "Viên nén",
    unit: "viên",
    threshold: 1000,
    batches: [
      {
        code: "P26A",
        expiry: "2026-12-15",
        onHand: 600,
        reserved: 200,
        location: "Kệ A-01",
        storage: "Kho thường · dưới 30°C theo nhãn",
      },
      {
        code: "P26B",
        expiry: "2027-04-30",
        onHand: 800,
        reserved: 0,
        location: "Kệ A-02",
        storage: "Khô, tránh ánh sáng",
      },
      {
        code: "P26C",
        expiry: "2027-08-31",
        onHand: 1000,
        reserved: 0,
        location: "Kệ A-03",
        storage: "Khô, tránh ánh sáng",
      },
    ],
  },
  {
    id: "TH-002",
    name: "Amoxicillin 500 mg",
    code: "TH-002",
    form: "Viên nang",
    unit: "viên",
    threshold: 600,
    batches: [
      {
        code: "AM26A",
        expiry: "2027-01-09",
        onHand: 600,
        reserved: 200,
        location: "Kệ B-01",
        storage: "Khô, tránh ánh sáng",
      },
      {
        code: "AM26B",
        expiry: "2027-06-20",
        onHand: 600,
        reserved: 0,
        location: "Kệ B-02",
        storage: "Khô, tránh ánh sáng",
      },
    ],
  },
  {
    id: "TH-003",
    name: "Natri clorid 0,9%",
    code: "TH-003",
    form: "Chai 500 ml",
    unit: "chai",
    threshold: 100,
    batches: [
      {
        code: "NC26A",
        expiry: "2026-12-10",
        onHand: 180,
        reserved: 0,
        location: "Kệ C-01",
        storage: "Tránh ánh sáng trực tiếp",
      },
    ],
  },
  {
    id: "TH-004",
    name: "Omeprazol 20 mg",
    code: "TH-004",
    form: "Viên nang",
    unit: "viên",
    threshold: 400,
    batches: [
      {
        code: "OM26A",
        expiry: "2027-03-15",
        onHand: 300,
        reserved: 0,
        location: "Kệ D-01",
        storage: "Dưới 30°C, nơi khô",
      },
      {
        code: "OM26B",
        expiry: "2027-06-30",
        onHand: 500,
        reserved: 0,
        location: "Kệ D-02",
        storage: "Dưới 30°C, nơi khô",
      },
    ],
  },
  {
    id: "TH-005",
    name: "Metformin 500 mg",
    code: "TH-005",
    form: "Viên nén",
    unit: "viên",
    threshold: 500,
    batches: [
      {
        code: "MT26A",
        expiry: "2027-08-31",
        onHand: 300,
        reserved: 0,
        location: "Kệ E-01",
        storage: "Dưới 30°C, tránh ẩm",
      },
    ],
  },
  {
    id: "TH-006",
    name: "Salbutamol 100 mcg",
    code: "TH-006",
    form: "Bình xịt",
    unit: "bình",
    threshold: 30,
    batches: [
      {
        code: "SB26A",
        expiry: "2027-09-30",
        onHand: 24,
        reserved: 0,
        location: "Tủ F-01",
        storage: "Tránh nhiệt và ánh sáng",
      },
    ],
  },
];

const initialMovements: Movement[] = [
  {
    id: "XK-021",
    date: "2026-10-21 09:12",
    type: "Xuất nội bộ",
    medicine: "Paracetamol 500 mg",
    batch: "P26A",
    delta: -200,
    balance: 2400,
    owner: "DS. Mai Linh",
  },
  {
    id: "NK-018",
    date: "2026-10-20 15:40",
    type: "Nhập kho",
    medicine: "Paracetamol 500 mg",
    batch: "P26C",
    delta: 1000,
    balance: 2600,
    owner: "DS. An Nguyễn",
  },
  {
    id: "XK-017",
    date: "2026-10-18 10:05",
    type: "Xuất nội bộ",
    medicine: "Paracetamol 500 mg",
    batch: "P26A",
    delta: -400,
    balance: 1600,
    owner: "DS. Mai Linh",
  },
  {
    id: "NK-016",
    date: "2026-10-16 08:45",
    type: "Nhập kho",
    medicine: "Amoxicillin 500 mg",
    batch: "AM26B",
    delta: 600,
    balance: 1200,
    owner: "DS. An Nguyễn",
  },
];

const initialTransfers: Transfer[] = [
  {
    id: "ĐC-012",
    medicineId: "TH-001",
    medicine: "Paracetamol 500 mg",
    batch: "P26A",
    expiry: "2026-12-15",
    quantity: 300,
    unit: "viên",
    from: "BV An Hòa / Kho trung tâm",
    to: "TTYT Tân Lộc / Kho Dược",
    status: "Bản nháp",
    createdAt: "22/10/2026",
  },
  {
    id: "ĐC-011",
    medicineId: "TH-003",
    medicine: "Natri clorid 0,9%",
    batch: "NC26A",
    expiry: "2026-12-10",
    quantity: 40,
    unit: "chai",
    from: "BV An Hòa / Kho trung tâm",
    to: "Phòng khám Bình Minh",
    status: "Chờ xác nhận cơ sở nhận",
    createdAt: "21/10/2026",
  },
];

const navItems = [
  { id: "overview", label: "Tổng quan", icon: LayoutDashboard },
  { id: "inventory", label: "Tồn kho", icon: Package },
  { id: "batches", label: "Lô & hạn dùng", icon: CalendarDays },
  { id: "movements", label: "Phiếu nhập / xuất", icon: ClipboardList },
  { id: "transfers", label: "Điều chuyển", icon: ArrowDownUp },
] as const;

const systemRoleLabels: Record<string, string> = {
  super_admin: "Quản trị hệ thống tối cao",
  ops_admin: "Quản trị vận hành & đối tác",
  medical_reviewer: "Hội đồng chuyên môn y tế",
  content_moderator: "Kiểm duyệt nội dung & chia sẻ",
};

function getSystemRoleLabel(roles: string[]) {
  return (
    roles.map((role) => systemRoleLabels[role] ?? role).join(", ") ||
    "Thành viên MedLink"
  );
}

type PageId = (typeof navItems)[number]["id"];
type DialogKind = "stock-in" | "transfer" | null;

function formatNumber(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function daysUntil(value: string) {
  return Math.ceil(
    (new Date(`${value}T00:00:00Z`).getTime() - Date.UTC(2026, 9, 22)) /
      86400000,
  );
}

function getBalances(medicine: Medicine) {
  return medicine.batches.reduce(
    (total, batch) => ({
      onHand: total.onHand + batch.onHand,
      reserved: total.reserved + batch.reserved,
    }),
    { onHand: 0, reserved: 0 },
  );
}

function getExpiryTone(date: string) {
  const days = daysUntil(date);
  return days <= 30 ? "danger" : days <= 90 ? "warning" : "success";
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "green",
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Package;
  tone?: "green" | "amber" | "red" | "blue";
}) {
  return (
    <article
      className={`${styles.metricCard} ${styles[`metric${tone[0].toUpperCase()}${tone.slice(1)}`]}`}
    >
      <div className={styles.metricTop}>
        <span>{label}</span>
        <i>
          <Icon size={17} />
        </i>
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function PageTitle({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className={styles.pageTitle}>
      <div>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1>{title}</h1>
        <p className={styles.pageDescription}>{description}</p>
      </div>
      {action && <div className={styles.titleActions}>{action}</div>}
    </div>
  );
}

function EmptyTable({ text }: { text: string }) {
  return (
    <div className={styles.emptyTable}>
      <Package size={21} />
      <span>{text}</span>
    </div>
  );
}

function OverviewPage({
  medicines,
  movements,
  transfers,
  onNavigate,
}: {
  medicines: Medicine[];
  movements: Movement[];
  transfers: Transfer[];
  onNavigate: (page: PageId) => void;
}) {
  const lots = medicines.flatMap((medicine) =>
    medicine.batches.map((batch) => ({
      ...batch,
      medicine: medicine.name,
      unit: medicine.unit,
    })),
  );
  const expiringLots = lots
    .filter((lot) => daysUntil(lot.expiry) <= 90 && daysUntil(lot.expiry) >= 0)
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  const lowStock = medicines.filter(
    (medicine) =>
      getBalances(medicine).onHand - getBalances(medicine).reserved <
      medicine.threshold,
  );
  const pendingTransfers = transfers.filter(
    (transfer) => transfer.status !== "Đã duyệt",
  ).length;
  const totalProducts = medicines.length;
  const totalStock = medicines.reduce(
    (sum, medicine) => sum + getBalances(medicine).onHand,
    0,
  );

  return (
    <>
      <PageTitle
        eyebrow="KHÔNG GIAN ĐIỀU PHỐI"
        title="Tổng quan"
        description="Góc nhìn chung về nguồn thuốc và các việc cần rà soát hôm nay."
        action={
          <button className={styles.secondaryButton}>
            <Download size={15} /> Xuất tổng hợp
          </button>
        }
      />
      <div className={styles.alertStrip}>
        <span className={styles.alertIcon}>
          <Activity size={17} />
        </span>
        <div>
          <strong>Chào buổi sáng, Dược sĩ Mai Linh</strong>
          <p>
            Ưu tiên kiểm tra lô gần hạn và xác nhận các đề nghị điều chuyển đang
            chờ.
          </p>
        </div>
        <span className={styles.todayLabel}>22/10/2026 · 09:30</span>
      </div>
      <div className={styles.metricsGrid}>
        <MetricCard
          label="Danh mục thuốc"
          value={formatNumber(totalProducts)}
          detail="Đang quản lý tại kho"
          icon={Package}
        />
        <MetricCard
          label="Tồn thực"
          value={formatNumber(totalStock)}
          detail="Đơn vị theo từng thuốc"
          icon={Boxes}
          tone="blue"
        />
        <MetricCard
          label="Lô cần rà soát"
          value={String(expiringLots.length).padStart(2, "0")}
          detail="Trong 90 ngày tới"
          icon={CalendarDays}
          tone="amber"
        />
        <MetricCard
          label="Điều chuyển chờ xử lý"
          value={String(pendingTransfers).padStart(2, "0")}
          detail="Chưa được hai bên duyệt"
          icon={Truck}
          tone="red"
        />
      </div>
      <div className={styles.dashboardGrid}>
        <section className={styles.card}>
          <div className={styles.cardHeading}>
            <div>
              <h2>Ưu tiên xử lý</h2>
              <p>Việc cần người có thẩm quyền rà soát</p>
            </div>
            <span className={styles.countBadge}>
              {expiringLots.length + pendingTransfers + lowStock.length} việc
            </span>
          </div>
          <div className={styles.priorityList}>
            {expiringLots.slice(0, 2).map((lot) => (
              <div className={styles.priorityRow} key={lot.code}>
                <span
                  className={`${styles.priorityIcon} ${styles.priorityAmber}`}
                >
                  <Clock3 size={16} />
                </span>
                <div>
                  <strong>
                    {lot.medicine} · lô {lot.code}
                  </strong>
                  <small>
                    Hạn {formatDate(lot.expiry)} · còn {daysUntil(lot.expiry)}{" "}
                    ngày
                  </small>
                </div>
                <button
                  aria-label={`Xem lô ${lot.code}`}
                  onClick={() => onNavigate("batches")}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            ))}
            {lowStock.slice(0, 2).map((medicine) => (
              <div className={styles.priorityRow} key={medicine.id}>
                <span
                  className={`${styles.priorityIcon} ${styles.priorityRed}`}
                >
                  <AlertTriangle size={16} />
                </span>
                <div>
                  <strong>{medicine.name}</strong>
                  <small>
                    Dưới ngưỡng · khả dụng{" "}
                    {formatNumber(
                      getBalances(medicine).onHand -
                        getBalances(medicine).reserved,
                    )}{" "}
                    {medicine.unit}
                  </small>
                </div>
                <button
                  aria-label={`Xem ${medicine.name}`}
                  onClick={() => onNavigate("inventory")}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            ))}
            {pendingTransfers > 0 && (
              <div className={styles.priorityRow}>
                <span
                  className={`${styles.priorityIcon} ${styles.priorityBlue}`}
                >
                  <ArrowDownUp size={16} />
                </span>
                <div>
                  <strong>{pendingTransfers} đề nghị điều chuyển</strong>
                  <small>Cần xác nhận nhu cầu và điều kiện tiếp nhận</small>
                </div>
                <button
                  aria-label="Mở điều chuyển"
                  onClick={() => onNavigate("transfers")}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            )}
          </div>
          <button
            className={styles.textButton}
            onClick={() => onNavigate("batches")}
          >
            Mở danh sách cần rà soát <ArrowRight size={14} />
          </button>
        </section>
        <section className={styles.card}>
          <div className={styles.cardHeading}>
            <div>
              <h2>Lô gần hạn</h2>
              <p>Rà soát tình trạng trước mọi quyết định xuất kho</p>
            </div>
            <CalendarDays size={18} className={styles.headingIcon} />
          </div>
          <div className={styles.expiryStack}>
            {expiringLots.slice(0, 3).map((lot) => (
              <div className={styles.expiryRow} key={lot.code}>
                <div className={styles.expiryDate}>
                  <strong>
                    {new Date(`${lot.expiry}T00:00:00Z`).getUTCDate()}
                  </strong>
                  <span>
                    {new Intl.DateTimeFormat("vi-VN", {
                      month: "short",
                      timeZone: "UTC",
                    }).format(new Date(`${lot.expiry}T00:00:00Z`))}
                  </span>
                </div>
                <div className={styles.expiryMeta}>
                  <strong>{lot.medicine}</strong>
                  <small>
                    Lô {lot.code} · {formatNumber(lot.onHand)} {lot.unit}
                  </small>
                </div>
                <span
                  className={`${styles.statusPill} ${styles[getExpiryTone(lot.expiry)]}`}
                >
                  {daysUntil(lot.expiry)} ngày
                </span>
              </div>
            ))}
          </div>
          <p className={styles.safetyCaption}>
            <ShieldCheck size={14} /> Ưu tiên FEFO khi phù hợp; không tự động
            xuất lô.
          </p>
        </section>
        <section className={`${styles.card} ${styles.recentCard}`}>
          <div className={styles.cardHeading}>
            <div>
              <h2>Biến động gần đây</h2>
              <p>Sổ kho · mọi giao dịch cần có chứng từ</p>
            </div>
            <button
              className={styles.textButton}
              onClick={() => onNavigate("movements")}
            >
              Xem sổ kho <ArrowRight size={14} />
            </button>
          </div>
          <MovementTable movements={movements.slice(0, 3)} compact />
        </section>
        <section className={`${styles.card} ${styles.transferCard}`}>
          <div className={styles.cardHeading}>
            <div>
              <h2>Đề nghị điều chuyển</h2>
              <p>Không giữ hàng hoặc trừ tồn ở trạng thái bản nháp</p>
            </div>
            <span className={styles.statusPill + " " + styles.pending}>
              {pendingTransfers} đang mở
            </span>
          </div>
          {transfers.slice(0, 2).map((transfer) => (
            <div className={styles.transferMini} key={transfer.id}>
              <span className={styles.transferIcon}>
                <Truck size={16} />
              </span>
              <div>
                <strong>
                  {transfer.id} · {transfer.medicine}
                </strong>
                <small>
                  {transfer.batch} · {formatNumber(transfer.quantity)}{" "}
                  {transfer.unit} → {transfer.to}
                </small>
              </div>
              <span
                className={`${styles.statusPill} ${transfer.status === "Bản nháp" ? styles.neutral : styles.pending}`}
              >
                {transfer.status}
              </span>
            </div>
          ))}
          <button
            className={styles.textButton}
            onClick={() => onNavigate("transfers")}
          >
            Quản lý điều chuyển <ArrowRight size={14} />
          </button>
        </section>
      </div>
      <p className={styles.disclaimer}>
        Dữ liệu minh họa · Không kết nối kho thật · Chuyên môn thẩm định, con
        người quyết định.
      </p>
    </>
  );
}

function InventoryPage({
  medicines,
  onCreateTransfer,
  onStockIn,
}: {
  medicines: Medicine[];
  onCreateTransfer: () => void;
  onStockIn: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Tất cả");
  const filtered = medicines.filter((medicine) => {
    const values =
      `${medicine.name} ${medicine.code} ${medicine.batches.map((batch) => batch.code).join(" ")}`.toLocaleLowerCase(
        "vi",
      );
    const balance = getBalances(medicine);
    const available = balance.onHand - balance.reserved;
    const matchesQuery = values.includes(query.toLocaleLowerCase("vi"));
    const matchesFilter =
      filter === "Tất cả" ||
      (filter === "Dưới ngưỡng" && available < medicine.threshold) ||
      (filter === "Có lô gần hạn" &&
        medicine.batches.some(
          (batch) =>
            daysUntil(batch.expiry) <= 90 && daysUntil(batch.expiry) >= 0,
        ));
    return matchesQuery && matchesFilter;
  });
  return (
    <>
      <PageTitle
        eyebrow="TÀI NGUYÊN · KHO TRUNG TÂM"
        title="Danh mục tồn kho"
        description="Theo dõi tồn thực, số lượng đã giữ và khả dụng theo từng thuốc."
        action={
          <>
            <button className={styles.secondaryButton}>
              <Download size={15} /> Xuất danh sách
            </button>
            <button className={styles.primaryButton} onClick={onStockIn}>
              <PackagePlus size={15} /> Nhập kho
            </button>
          </>
        }
      />
      <div className={styles.metricsGrid + " " + styles.metricsCompact}>
        <MetricCard
          label="Thuốc đang quản lý"
          value={String(medicines.length).padStart(2, "0")}
          detail="Trong phạm vi Kho trung tâm"
          icon={Package}
        />
        <MetricCard
          label="Lô đang quản lý"
          value={String(
            medicines.reduce(
              (total, medicine) => total + medicine.batches.length,
              0,
            ),
          ).padStart(2, "0")}
          detail="Thông tin lô và hạn dùng"
          icon={Boxes}
          tone="blue"
        />
        <MetricCard
          label="Lô gần hạn"
          value={String(
            medicines
              .flatMap((medicine) => medicine.batches)
              .filter(
                (batch) =>
                  daysUntil(batch.expiry) <= 90 && daysUntil(batch.expiry) >= 0,
              ).length,
          ).padStart(2, "0")}
          detail="Ngưỡng rà soát 90 ngày"
          icon={CalendarDays}
          tone="amber"
        />
        <MetricCard
          label="Dưới ngưỡng tồn"
          value={String(
            medicines.filter((medicine) => {
              const balance = getBalances(medicine);
              return balance.onHand - balance.reserved < medicine.threshold;
            }).length,
          ).padStart(2, "0")}
          detail="Cần xem xét kế hoạch bổ sung"
          icon={CircleAlert}
          tone="red"
        />
      </div>
      <section className={styles.card}>
        <div className={styles.tableToolbar}>
          <label className={styles.searchField}>
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm tên thuốc, mã thuốc hoặc số lô..."
            />
          </label>
          <div className={styles.toolbarActions}>
            <label className={styles.selectWrap}>
              <Filter size={14} />
              <select
                aria-label="Lọc tồn kho"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option>Tất cả</option>
                <option>Dưới ngưỡng</option>
                <option>Có lô gần hạn</option>
              </select>
              <ChevronDown size={14} />
            </label>
            <button
              className={styles.secondaryButton}
              onClick={onCreateTransfer}
            >
              <ArrowDownUp size={15} /> Tạo điều chuyển
            </button>
          </div>
        </div>
        <div className={styles.tableScroller}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>THUỐC / MÃ THUỐC</th>
                <th>LÔ</th>
                <th>TỒN THỰC</th>
                <th>ĐÃ GIỮ</th>
                <th>KHẢ DỤNG</th>
                <th>HẠN GẦN NHẤT</th>
                <th>CẢNH BÁO</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((medicine) => {
                const balance = getBalances(medicine);
                const available = balance.onHand - balance.reserved;
                const nearestExpiry = [...medicine.batches].sort((a, b) =>
                  a.expiry.localeCompare(b.expiry),
                )[0];
                const isLow = available < medicine.threshold;
                const isNear =
                  daysUntil(nearestExpiry.expiry) <= 90 &&
                  daysUntil(nearestExpiry.expiry) >= 0;
                return (
                  <tr key={medicine.id}>
                    <td>
                      <strong>{medicine.name}</strong>
                      <small>
                        {medicine.code} · {medicine.form} · đơn vị:{" "}
                        {medicine.unit}
                      </small>
                    </td>
                    <td>
                      <span className={styles.codePill}>
                        {medicine.batches.length} lô
                      </span>
                      <small>
                        {medicine.batches
                          .map((batch) => batch.code)
                          .join(" · ")}
                      </small>
                    </td>
                    <td>
                      {formatNumber(balance.onHand)}{" "}
                      <small>{medicine.unit}</small>
                    </td>
                    <td>
                      {formatNumber(balance.reserved)}{" "}
                      <small>{medicine.unit}</small>
                    </td>
                    <td>
                      <strong>{formatNumber(available)}</strong>{" "}
                      <small>{medicine.unit}</small>
                    </td>
                    <td>
                      {formatDate(nearestExpiry.expiry)}
                      <small>Lô {nearestExpiry.code}</small>
                    </td>
                    <td>
                      {isLow ? (
                        <span
                          className={`${styles.statusPill} ${styles.danger}`}
                        >
                          Dưới ngưỡng
                        </span>
                      ) : isNear ? (
                        <span
                          className={`${styles.statusPill} ${styles.warning}`}
                        >
                          Có lô gần hạn
                        </span>
                      ) : (
                        <span
                          className={`${styles.statusPill} ${styles.success}`}
                        >
                          Trong ngưỡng
                        </span>
                      )}
                      <button
                        className={styles.inlineAction}
                        onClick={onCreateTransfer}
                      >
                        Điều phối
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <EmptyTable text="Không tìm thấy thuốc phù hợp." />
          )}
        </div>
        <div className={styles.tableFoot}>
          <span>
            {filtered.length} / {medicines.length} thuốc ·{" "}
            {medicines.reduce(
              (sum, medicine) => sum + medicine.batches.length,
              0,
            )}{" "}
            lô
          </span>
          <span>Khả dụng = tồn thực − số lượng đã giữ</span>
        </div>
      </section>
      <div className={styles.noteBox}>
        <ShieldCheck size={17} />
        <p>
          <strong>Quy trình an toàn</strong>
          <span>
            Ưu tiên xem xét lô hạn gần phù hợp (FEFO); mọi nhập, xuất và điều
            chuyển cần được kiểm tra, phê duyệt và lưu vết.
          </span>
        </p>
      </div>
    </>
  );
}

function BatchesPage({ medicines }: { medicines: Medicine[] }) {
  const batches = medicines
    .flatMap((medicine) =>
      medicine.batches.map((batch) => ({ ...batch, medicine })),
    )
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  return (
    <>
      <PageTitle
        eyebrow="TÀI NGUYÊN · THEO DÕI LÔ"
        title="Lô & hạn dùng"
        description="Rà soát hạn dùng, vị trí lưu trữ và điều kiện bảo quản trước khi xuất."
        action={
          <button className={styles.secondaryButton}>
            <Download size={15} /> Xuất danh sách
          </button>
        }
      />
      <div className={styles.noteBox}>
        <CalendarDays size={17} />
        <p>
          <strong>Ưu tiên FEFO</strong>
          <span>
            Lô gần hạn được hiển thị trước để hỗ trợ rà soát. Cảnh báo không tự
            phê duyệt hoặc tạo giao dịch kho.
          </span>
        </p>
      </div>
      <section className={styles.card}>
        <div className={styles.cardHeading}>
          <div>
            <h2>Danh sách lô</h2>
            <p>{batches.length} lô · Sắp xếp theo hạn dùng gần nhất</p>
          </div>
          <span className={styles.codePill}>BV An Hòa · Kho trung tâm</span>
        </div>
        <div className={styles.tableScroller}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>LÔ / THUỐC</th>
                <th>HẠN DÙNG</th>
                <th>TỒN THỰC</th>
                <th>ĐÃ GIỮ</th>
                <th>KHẢ DỤNG</th>
                <th>VỊ TRÍ / BẢO QUẢN</th>
                <th>TRẠNG THÁI</th>
              </tr>
            </thead>
            <tbody>
              {batches.map(({ medicine, ...batch }) => {
                const available = batch.onHand - batch.reserved;
                const days = daysUntil(batch.expiry);
                return (
                  <tr key={batch.code}>
                    <td>
                      <strong>{batch.code}</strong>
                      <small>
                        {medicine.name} · {medicine.code}
                      </small>
                    </td>
                    <td>
                      <strong>{formatDate(batch.expiry)}</strong>
                      <small>Còn {days} ngày</small>
                    </td>
                    <td>
                      {formatNumber(batch.onHand)}{" "}
                      <small>{medicine.unit}</small>
                    </td>
                    <td>
                      {formatNumber(batch.reserved)}{" "}
                      <small>{medicine.unit}</small>
                    </td>
                    <td>
                      <strong>{formatNumber(available)}</strong>{" "}
                      <small>{medicine.unit}</small>
                    </td>
                    <td>
                      <strong>{batch.location}</strong>
                      <small>{batch.storage}</small>
                    </td>
                    <td>
                      <span
                        className={`${styles.statusPill} ${styles[getExpiryTone(batch.expiry)]}`}
                      >
                        {days <= 30
                          ? "Cần rà soát"
                          : days <= 90
                            ? "Gần hạn"
                            : "Đang theo dõi"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className={styles.tableFoot}>
          <span>Dữ liệu mẫu · Không kết nối kho thật</span>
          <span>Không xuất lô hết hạn hoặc không đủ điều kiện.</span>
        </div>
      </section>
    </>
  );
}

function MovementTable({
  movements,
  compact = false,
}: {
  movements: Movement[];
  compact?: boolean;
}) {
  return (
    <div className={styles.tableScroller}>
      <table
        className={`${styles.dataTable} ${compact ? styles.compactTable : ""}`}
      >
        <thead>
          <tr>
            <th>NGÀY</th>
            <th>CHỨNG TỪ / LOẠI</th>
            <th>THUỐC / LÔ</th>
            <th>BIẾN ĐỘNG</th>
            <th>ĐẦU MỐI</th>
          </tr>
        </thead>
        <tbody>
          {movements.map((movement) => (
            <tr key={movement.id}>
              <td>
                {formatDate(movement.date.slice(0, 10))}
                <small>{movement.date.slice(11)}</small>
              </td>
              <td>
                <strong>{movement.id}</strong>
                <small>{movement.type}</small>
              </td>
              <td>
                <strong>{movement.medicine}</strong>
                <small>Lô {movement.batch}</small>
              </td>
              <td>
                <span
                  className={
                    movement.delta > 0 ? styles.deltaIn : styles.deltaOut
                  }
                >
                  {movement.delta > 0 ? "+" : "−"}
                  {formatNumber(Math.abs(movement.delta))}
                </span>
                <small>Tồn sau: {formatNumber(movement.balance)}</small>
              </td>
              <td>{movement.owner}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {movements.length === 0 && <EmptyTable text="Chưa có biến động kho." />}
    </div>
  );
}

function MovementsPage({
  movements,
  onStockIn,
}: {
  movements: Movement[];
  onStockIn: () => void;
}) {
  return (
    <>
      <PageTitle
        eyebrow="TÀI NGUYÊN · NHẬT KÝ KHO"
        title="Phiếu nhập / xuất"
        description="Sổ biến động theo chứng từ; chỉ ghi nhận sau khi giao dịch được duyệt."
        action={
          <>
            <button className={styles.secondaryButton}>
              <Download size={15} /> Xuất sổ kho
            </button>
            <button className={styles.primaryButton} onClick={onStockIn}>
              <Plus size={15} /> Tạo phiếu nhập
            </button>
          </>
        }
      />
      <div className={styles.noteBox}>
        <History size={17} />
        <p>
          <strong>Lịch sử có thể đối chiếu</strong>
          <span>
            Bản nháp không làm thay đổi tồn. Mỗi giao dịch cần có số chứng từ,
            lô, số lượng và người xác nhận.
          </span>
        </p>
      </div>
      <section className={styles.card}>
        <div className={styles.cardHeading}>
          <div>
            <h2>Sổ kho · Kho trung tâm An Hòa</h2>
            <p>{movements.length} biến động gần nhất · Dữ liệu minh họa</p>
          </div>
          <button className={styles.filterButton}>
            <Filter size={15} /> Tất cả giao dịch <ChevronDown size={14} />
          </button>
        </div>
        <MovementTable movements={movements} />
        <div className={styles.tableFoot}>
          <span>Đang hiển thị {movements.length} biến động</span>
          <span>Đơn vị theo từng mặt hàng</span>
        </div>
      </section>
    </>
  );
}

function TransferPage({
  transfers,
  onCreate,
  onUpdateStatus,
}: {
  transfers: Transfer[];
  onCreate: () => void;
  onUpdateStatus: (transfer: Transfer) => void;
}) {
  return (
    <>
      <PageTitle
        eyebrow="ĐIỀU PHỐI · HAI CƠ SỞ PHÊ DUYỆT"
        title="Điều chuyển thuốc"
        description="Đề nghị, xác nhận nhu cầu, kiểm tra lô và ghi nhận bàn giao theo từng bước."
        action={
          <button className={styles.primaryButton} onClick={onCreate}>
            <Plus size={15} /> Tạo đề nghị
          </button>
        }
      />
      <div className={styles.noteBox}>
        <ShieldCheck size={17} />
        <p>
          <strong>Không tự động trừ tồn kho</strong>
          <span>
            Chỉ cập nhật sổ kho sau khi cơ sở nhận xác nhận, cơ sở xuất duyệt và
            bàn giao được ghi nhận.
          </span>
        </p>
      </div>
      <section className={styles.card}>
        <div className={styles.cardHeading}>
          <div>
            <h2>Hồ sơ điều chuyển</h2>
            <p>{transfers.length} hồ sơ · Hai cơ sở cần xác nhận</p>
          </div>
          <button className={styles.secondaryButton}>
            <Download size={15} /> Xuất danh sách
          </button>
        </div>
        <div className={styles.transferList}>
          {transfers.map((transfer) => (
            <article className={styles.transferItem} key={transfer.id}>
              <div className={styles.transferItemHeader}>
                <div className={styles.transferItemTitle}>
                  <span className={styles.transferIcon}>
                    <Truck size={17} />
                  </span>
                  <div>
                    <strong>
                      {transfer.id} <span>· {transfer.createdAt}</span>
                    </strong>
                    <small>
                      {transfer.medicine} · lô {transfer.batch} · hạn{" "}
                      {formatDate(transfer.expiry)}
                    </small>
                  </div>
                </div>
                <span
                  className={`${styles.statusPill} ${transfer.status === "Đã duyệt" ? styles.success : transfer.status === "Bản nháp" ? styles.neutral : styles.pending}`}
                >
                  {transfer.status}
                </span>
              </div>
              <div className={styles.routeRow}>
                <div>
                  <small>CƠ SỞ XUẤT</small>
                  <strong>{transfer.from}</strong>
                </div>
                <ArrowRight size={16} />
                <div>
                  <small>CƠ SỞ NHẬN</small>
                  <strong>{transfer.to}</strong>
                </div>
                <div className={styles.transferQuantity}>
                  <strong>
                    {formatNumber(transfer.quantity)} {transfer.unit}
                  </strong>
                  <small>Số lượng đề nghị</small>
                </div>
              </div>
              <div className={styles.transferFooter}>
                <span>
                  <ClipboardCheck size={14} />{" "}
                  {transfer.status === "Bản nháp"
                    ? "Chưa gửi · Chưa giữ hàng"
                    : transfer.status === "Chờ xác nhận cơ sở nhận"
                      ? "Chờ cơ sở nhận xác nhận nhu cầu và điều kiện tiếp nhận"
                      : transfer.status === "Chờ duyệt cơ sở xuất"
                        ? "Bên nhận đã xác nhận · Chờ bên xuất duyệt"
                        : "Đã duyệt · Đã ghi nhận trong sổ kho mẫu"}
                </span>
                {transfer.status !== "Đã duyệt" && (
                  <button
                    className={styles.secondaryButton}
                    onClick={() => onUpdateStatus(transfer)}
                  >
                    {transfer.status === "Bản nháp"
                      ? "Gửi phê duyệt"
                      : transfer.status === "Chờ xác nhận cơ sở nhận"
                        ? "Xác nhận bên nhận"
                        : "Duyệt & ghi sổ"}{" "}
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

function StockInDialog({
  medicines,
  onClose,
  onSubmit,
}: {
  medicines: Medicine[];
  onClose: () => void;
  onSubmit: (entry: {
    medicineId: string;
    batchCode: string;
    expiry: string;
    quantity: number;
  }) => void;
}) {
  const [medicineId, setMedicineId] = useState(medicines[0]?.id ?? "");
  const [batchCode, setBatchCode] = useState("");
  const [expiry, setExpiry] = useState("");
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState("");
  const selected = medicines.find((medicine) => medicine.id === medicineId);
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const count = Number(quantity);
    if (
      !batchCode.trim() ||
      !expiry ||
      !Number.isInteger(count) ||
      count <= 0
    ) {
      setError("Vui lòng nhập mã lô, hạn dùng và số lượng nguyên dương.");
      return;
    }
    onSubmit({
      medicineId,
      batchCode: batchCode.trim().toUpperCase(),
      expiry,
      quantity: count,
    });
  };
  return (
    <div
      className={styles.modalBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="stock-in-title"
      >
        <div className={styles.modalHeader}>
          <div>
            <p className={styles.eyebrow}>KHO TRUNG TÂM · BẢN DEMO</p>
            <h2 id="stock-in-title">Tạo phiếu nhập kho</h2>
          </div>
          <button
            className={styles.iconButton}
            aria-label="Đóng"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={submit}>
          <label className={styles.field}>
            Thuốc
            <select
              required
              value={medicineId}
              onChange={(event) => setMedicineId(event.target.value)}
            >
              {medicines.map((medicine) => (
                <option value={medicine.id} key={medicine.id}>
                  {medicine.name} · {medicine.code}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Mã lô
              <input
                required
                value={batchCode}
                onChange={(event) => setBatchCode(event.target.value)}
                placeholder="Ví dụ: P26D"
              />
            </label>
            <label className={styles.field}>
              Hạn dùng
              <input
                required
                type="date"
                value={expiry}
                onChange={(event) => setExpiry(event.target.value)}
              />
            </label>
          </div>
          <label className={styles.field}>
            Số lượng nhập ({selected?.unit ?? "đơn vị"})
            <input
              required
              min="1"
              step="1"
              type="number"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="Nhập số lượng"
            />
          </label>
          {error && (
            <p className={styles.formError} role="alert">
              {error}
            </p>
          )}
          <div className={styles.modalNote}>
            <InfoIcon />
            <span>
              Phiếu nhập mẫu sẽ cập nhật tồn trong phiên demo này. Không ghi vào
              kho thực.
            </span>
          </div>
          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={onClose}
            >
              Hủy
            </button>
            <button type="submit" className={styles.primaryButton}>
              <Check size={15} /> Ghi phiếu nhập mẫu
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function InfoIcon() {
  return <CircleAlert size={16} />;
}

function TransferDialog({
  medicines,
  onClose,
  onSubmit,
}: {
  medicines: Medicine[];
  onClose: () => void;
  onSubmit: (transfer: Omit<Transfer, "id" | "createdAt" | "status">) => void;
}) {
  const [medicineId, setMedicineId] = useState(medicines[0]?.id ?? "");
  const [batchCode, setBatchCode] = useState("");
  const [to, setTo] = useState("TTYT Tân Lộc / Kho Dược");
  const [quantity, setQuantity] = useState("");
  const [purpose, setPurpose] = useState("Cân đối nguồn thuốc giữa cơ sở");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const medicine = medicines.find((item) => item.id === medicineId);
  const eligibleBatches =
    medicine?.batches.filter(
      (batch) =>
        batch.onHand - batch.reserved > 0 && daysUntil(batch.expiry) >= 0,
    ) ?? [];
  const batch =
    eligibleBatches.find((item) => item.code === batchCode) ??
    eligibleBatches[0];
  const available = batch ? batch.onHand - batch.reserved : 0;
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const count = Number(quantity);
    if (
      !medicine ||
      !batch ||
      !to.trim() ||
      !purpose.trim() ||
      !Number.isInteger(count) ||
      count <= 0 ||
      count > available ||
      !confirmed
    ) {
      setError(
        count > available && count > 0
          ? "Số lượng vượt quá khả năng dụng của lô đã chọn."
          : "Kiểm tra các thông tin bắt buộc và xác nhận đã rà soát lô.",
      );
      return;
    }
    onSubmit({
      medicineId: medicine.id,
      medicine: medicine.name,
      batch: batch.code,
      expiry: batch.expiry,
      quantity: count,
      unit: medicine.unit,
      from: "BV An Hòa / Kho trung tâm",
      to,
    });
  };
  return (
    <div
      className={styles.modalBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-title"
      >
        <div className={styles.modalHeader}>
          <div>
            <p className={styles.eyebrow}>ĐIỀU CHUYỂN · CHƯA GIỮ HÀNG</p>
            <h2 id="transfer-title">Tạo đề nghị điều chuyển</h2>
          </div>
          <button
            className={styles.iconButton}
            aria-label="Đóng"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={submit}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Thuốc
              <select
                required
                value={medicineId}
                onChange={(event) => {
                  setMedicineId(event.target.value);
                  setBatchCode("");
                }}
              >
                {medicines.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Lô điều chuyển
              <select
                required
                value={batch?.code ?? ""}
                onChange={(event) => setBatchCode(event.target.value)}
              >
                {eligibleBatches.map((item) => (
                  <option value={item.code} key={item.code}>
                    {item.code} · HSD {formatDate(item.expiry)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.availabilityBox}>
            <span>Khả dụng ở lô</span>
            <strong>
              {formatNumber(available)} {medicine?.unit}
            </strong>
            <small>Không đề xuất lô hết hạn hoặc không khả dụng.</small>
          </div>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Cơ sở nhận
              <select
                value={to}
                onChange={(event) => setTo(event.target.value)}
              >
                <option>TTYT Tân Lộc / Kho Dược</option>
                <option>Phòng khám Bình Minh</option>
                <option>BV An Hòa / Kho Dược</option>
              </select>
            </label>
            <label className={styles.field}>
              Số lượng đề nghị
              <input
                required
                min="1"
                max={available}
                step="1"
                type="number"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder={`Tối đa ${available}`}
              />
            </label>
          </div>
          <label className={styles.field}>
            Mục đích
            <textarea
              required
              value={purpose}
              onChange={(event) => setPurpose(event.target.value)}
              rows={2}
            />
          </label>
          <label className={styles.checkField}>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              Tôi đã kiểm tra lô, số lượng khả dụng và điều kiện tiếp nhận; chỉ
              bàn giao sau khi hai cơ sở phê duyệt.
            </span>
          </label>
          {error && (
            <p className={styles.formError} role="alert">
              {error}
            </p>
          )}
          <div className={styles.modalNote}>
            <InfoIcon />
            <span>
              Đề nghị được tạo ở trạng thái bản nháp. Tồn kho chỉ cập nhật sau
              khi cơ sở nhận xác nhận và cơ sở xuất phê duyệt.
            </span>
          </div>
          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={onClose}
            >
              Hủy
            </button>
            <button type="submit" className={styles.primaryButton}>
              <Plus size={15} /> Lưu bản nháp
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function PharmacySystem({
  user,
}: {
  user: { name: string; email: string; systemRoles: string[] };
}) {
  const router = useRouter();
  const [activePage, setActivePage] = useState<PageId>("overview");
  const [medicines, setMedicines] = useState(initialMedicines);
  const [movements, setMovements] = useState(initialMovements);
  const [transfers, setTransfers] = useState(initialTransfers);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountPanel, setAccountPanel] = useState<"profile" | "settings" | null>(null);
  const [expiryNotifications, setExpiryNotifications] = useState(true);
  const [transferNotifications, setTransferNotifications] = useState(true);
  const [notice, setNotice] = useState("");
  const pageTitle =
    navItems.find((item) => item.id === activePage)?.label ?? "Tổng quan";

  const totalStock = useMemo(
    () =>
      medicines.reduce(
        (sum, medicine) => sum + getBalances(medicine).onHand,
        0,
      ),
    [medicines],
  );

  const createStockEntry = (entry: {
    medicineId: string;
    batchCode: string;
    expiry: string;
    quantity: number;
  }) => {
    const medicine = medicines.find((item) => item.id === entry.medicineId);
    if (!medicine) return;
    const existing = medicine.batches.find(
      (batch) =>
        batch.code.toLocaleLowerCase() === entry.batchCode.toLocaleLowerCase(),
    );
    setMedicines((current) =>
      current.map((item) =>
        item.id !== medicine.id
          ? item
          : {
              ...item,
              batches: existing
                ? item.batches.map((batch) =>
                    batch.code === existing.code
                      ? { ...batch, onHand: batch.onHand + entry.quantity }
                      : batch,
                  )
                : [
                    ...item.batches,
                    {
                      code: entry.batchCode,
                      expiry: entry.expiry,
                      onHand: entry.quantity,
                      reserved: 0,
                      location: "Chờ xếp kệ",
                      storage: "Theo nhãn sản phẩm",
                    },
                  ],
            },
      ),
    );
    setMovements((current) => [
      {
        id: `NK-${String(19 + current.filter((row) => row.type === "Nhập kho").length).padStart(3, "0")}`,
        date: "2026-10-22 09:45",
        type: "Nhập kho",
        medicine: medicine.name,
        batch: entry.batchCode,
        delta: entry.quantity,
        balance: getBalances(medicine).onHand + entry.quantity,
        owner: "DS. Mai Linh",
      },
      ...current,
    ]);
    setNotice(
      `Đã ghi phiếu nhập mẫu ${entry.batchCode} · ${formatNumber(entry.quantity)} ${medicine.unit}.`,
    );
    setDialog(null);
  };

  const createTransfer = (
    transfer: Omit<Transfer, "id" | "createdAt" | "status">,
  ) => {
    const nextId = `ĐC-${String(13 + transfers.length - initialTransfers.length).padStart(3, "0")}`;
    setTransfers((current) => [
      { ...transfer, id: nextId, createdAt: "22/10/2026", status: "Bản nháp" },
      ...current,
    ]);
    setNotice(`${nextId} đã lưu ở trạng thái bản nháp; tồn kho chưa thay đổi.`);
    setDialog(null);
  };

  const updateTransfer = (transfer: Transfer) => {
    if (transfer.status === "Bản nháp") {
      setTransfers((current) =>
        current.map((item) =>
          item.id === transfer.id
            ? { ...item, status: "Chờ xác nhận cơ sở nhận" }
            : item,
        ),
      );
      setNotice(`${transfer.id} đã gửi cơ sở nhận xác nhận.`);
      return;
    }
    if (transfer.status === "Chờ xác nhận cơ sở nhận") {
      setTransfers((current) =>
        current.map((item) =>
          item.id === transfer.id
            ? { ...item, status: "Chờ duyệt cơ sở xuất" }
            : item,
        ),
      );
      setNotice(
        `${transfer.id}: cơ sở nhận đã xác nhận nhu cầu mẫu; chờ cơ sở xuất duyệt.`,
      );
      return;
    }
    const medicine = medicines.find((item) => item.id === transfer.medicineId);
    const batch = medicine?.batches.find(
      (item) => item.code === transfer.batch,
    );
    const available = batch ? batch.onHand - batch.reserved : 0;
    if (
      !medicine ||
      !batch ||
      transfer.quantity > available ||
      daysUntil(batch.expiry) < 0
    ) {
      setNotice(
        "Không thể duyệt: lô không còn đủ khả dụng hoặc đã hết hạn. Hãy rà soát lại.",
      );
      return;
    }
    setMedicines((current) =>
      current.map((item) =>
        item.id !== medicine.id
          ? item
          : {
              ...item,
              batches: item.batches.map((row) =>
                row.code === batch.code
                  ? { ...row, onHand: row.onHand - transfer.quantity }
                  : row,
              ),
            },
      ),
    );
    setMovements((current) => [
      {
        id: `XK-${String(22 + current.filter((row) => row.type === "Xuất nội bộ").length).padStart(3, "0")}`,
        date: "2026-10-22 10:00",
        type: "Xuất nội bộ",
        medicine: medicine.name,
        batch: batch.code,
        delta: -transfer.quantity,
        balance: getBalances(medicine).onHand - transfer.quantity,
        owner: "DS. Mai Linh",
      },
      ...current,
    ]);
    setTransfers((current) =>
      current.map((item) =>
        item.id === transfer.id ? { ...item, status: "Đã duyệt" } : item,
      ),
    );
    setNotice(
      `${transfer.id} đã được duyệt trong bản demo và ghi vào sổ kho mẫu.`,
    );
  };

  return (
    <main className={styles.appShell}>
      <aside className={styles.sidebar}>
        <a
          className={styles.brand}
          href="/quan-ly"
          aria-label="MedLink · Trang quản lý"
        >
          <span className={styles.brandMark}>
            <Activity size={19} />
          </span>
          <span>
            <strong>MedLink</strong>
            <small>PHARMACY NETWORK</small>
          </span>
        </a>
        <div className={styles.branchSelector}>
          <span className={styles.branchIcon}>
            <Store size={17} />
          </span>
          <span>
            <small>ĐƠN VỊ ĐANG XEM</small>
            <strong>BV An Hòa</strong>
            <small>Kho trung tâm</small>
          </span>
          <ChevronDown size={15} />
        </div>
        <div className={styles.navLabel}>KHÔNG GIAN ĐIỀU PHỐI</div>
        <nav
          className={styles.mainNav}
          aria-label="Điều hướng quản lý nhà thuốc"
        >
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`${styles.navItem} ${activePage === id ? styles.navActive : ""}`}
              onClick={() => {
                setActivePage(id);
                setNotice("");
              }}
            >
              <Icon size={17} />
              <span>{label}</span>
              {id === "transfers" &&
                transfers.some(
                  (transfer) => transfer.status !== "Đã duyệt",
                ) && (
                  <i>
                    {
                      transfers.filter(
                        (transfer) => transfer.status !== "Đã duyệt",
                      ).length
                    }
                  </i>
                )}
            </button>
          ))}
        </nav>
        <div className={styles.sidebarSection}>
          <span className={styles.navLabel}>TÀI NGUYÊN</span>
          <button
            className={styles.navItem}
            onClick={() => setActivePage("inventory")}
          >
            <FileText size={17} />
            <span>Quy trình an toàn</span>
          </button>
          <button
            className={styles.navItem}
            onClick={() =>
              setNotice(
                "Trung tâm trợ giúp · Hướng dẫn được minh họa trong bản demo.",
              )
            }
          >
            <ShieldCheck size={17} />
            <span>Trung tâm trợ giúp</span>
          </button>
        </div>
        <div className={styles.sidebarBottom}>
          <div className={styles.accountMenuWrap}>
            <button
              type="button"
              className={styles.operator}
              aria-expanded={accountMenuOpen}
              aria-haspopup="true"
              aria-controls="account-menu"
              onClick={() => setAccountMenuOpen((open) => !open)}
            >
              <span className={styles.operatorAvatar}>{user.name.trim().slice(0, 2).toLocaleUpperCase()}</span>
              <span>
                <strong>{user.name}</strong>
                <small>{getSystemRoleLabel(user.systemRoles)}</small>
              </span>
              <ChevronDown size={15} />
            </button>
            {accountMenuOpen && (
              <div className={styles.accountMenu} id="account-menu">
                <div className={styles.accountMenuHeader}>
                  <span className={styles.operatorAvatar}>{user.name.trim().slice(0, 2).toLocaleUpperCase()}</span>
                  <span>
                    <strong>{user.name}</strong>
                    <small>{getSystemRoleLabel(user.systemRoles)}</small>
                    <small>{user.email}</small>
                  </span>
                </div>
                <div className={styles.accountMenuDivider} />
                <button
                  type="button"
                  className={styles.accountMenuItem}
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setAccountPanel("profile");
                  }}
                >
                  <UserRound size={15} />
                  <span>Thông tin tài khoản</span>
                </button>
                <button
                  type="button"
                  className={styles.accountMenuItem}
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setAccountPanel("settings");
                  }}
                >
                  <Settings size={15} />
                  <span>Cài đặt</span>
                </button>
                <button
                  type="button"
                  className={`${styles.accountMenuItem} ${styles.accountMenuLogout}`}
                  onClick={async () => {
                    setAccountMenuOpen(false);
                    await authClient.signOut();
                    router.replace("/quan-ly/dang-nhap");
                    router.refresh();
                  }}
                >
                  <LogOut size={15} />
                  <span>Đăng xuất</span>
                </button>
              </div>
            )}
          </div>
          <div className={styles.securityLine}>
            <ShieldCheck size={14} />
            <span>Phân quyền · Hoạt động mẫu</span>
          </div>
        </div>
      </aside>
      <section className={styles.mainArea}>
        <header className={styles.topbar}>
          <div className={styles.breadcrumb}>
            <span>MedLink</span>
            <ChevronRight size={14} />
            <strong>{pageTitle}</strong>
          </div>
          <div className={styles.topActions}>
            <span className={styles.demoTag}>
              <i /> DỮ LIỆU MINH HỌA
            </span>
            <button
              className={styles.topIcon}
              aria-label="Thông báo"
              onClick={() =>
                setNotice("Không có thông báo mới trong dữ liệu mẫu.")
              }
            >
              <Bell size={17} />
              <i />
            </button>
            <span className={styles.topDivider} />
            <span className={styles.topDate}>
              <CalendarDays size={15} /> Thứ Năm, 22/10/2026
            </span>
          </div>
        </header>
        <div className={styles.workspace}>
          <div className={styles.mobileBranch}>
            <Store size={16} />
            <span>BV An Hòa · Kho trung tâm</span>
            <ChevronDown size={14} />
          </div>
          {notice && (
            <div className={styles.toast} role="status">
              <CheckCircle2 size={16} />
              <span>{notice}</span>
              <button aria-label="Đóng thông báo" onClick={() => setNotice("")}>
                <X size={15} />
              </button>
            </div>
          )}
          {activePage === "overview" && (
            <OverviewPage
              medicines={medicines}
              movements={movements}
              transfers={transfers}
              onNavigate={setActivePage}
            />
          )}
          {activePage === "inventory" && (
            <InventoryPage
              medicines={medicines}
              onCreateTransfer={() => setDialog("transfer")}
              onStockIn={() => setDialog("stock-in")}
            />
          )}
          {activePage === "batches" && <BatchesPage medicines={medicines} />}
          {activePage === "movements" && (
            <MovementsPage
              movements={movements}
              onStockIn={() => setDialog("stock-in")}
            />
          )}
          {activePage === "transfers" && (
            <TransferPage
              transfers={transfers}
              onCreate={() => setDialog("transfer")}
              onUpdateStatus={updateTransfer}
            />
          )}
          <footer className={styles.footer}>
            <span>MedLink © 2026 · Dự án ý tưởng</span>
            <span>Dữ liệu minh họa · Không có giao dịch thuốc thực tế</span>
          </footer>
        </div>
      </section>
      {dialog === "stock-in" && (
        <StockInDialog
          medicines={medicines}
          onClose={() => setDialog(null)}
          onSubmit={createStockEntry}
        />
      )}
      {dialog === "transfer" && (
        <TransferDialog
          medicines={medicines}
          onClose={() => setDialog(null)}
          onSubmit={createTransfer}
        />
      )}
      {accountPanel && (
        <div
          className={styles.modalBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAccountPanel(null);
          }}
        >
          <section
            className={`${styles.modal} ${styles.accountPanel}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-panel-title"
          >
            <div className={styles.modalHeader}>
              <div>
                <p className={styles.eyebrow}>TÀI KHOẢN MEDLINK</p>
                <h2 id="account-panel-title">
                  {accountPanel === "profile" ? "Thông tin tài khoản" : "Cài đặt tài khoản"}
                </h2>
              </div>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Đóng"
                onClick={() => setAccountPanel(null)}
              >
                <X size={18} />
              </button>
            </div>
            {accountPanel === "profile" ? (
              <div className={styles.accountDetails}>
                <div className={styles.accountDetailRow}>
                  <span>Họ và tên</span>
                  <strong>{user.name}</strong>
                </div>
                <div className={styles.accountDetailRow}>
                  <span>Vai trò</span>
                  <strong>{getSystemRoleLabel(user.systemRoles)}</strong>
                </div>
                <div className={styles.accountDetailRow}>
                  <span>Email</span>
                  <strong>{user.email}</strong>
                </div>
                <div className={styles.accountDetailRow}>
                  <span>Đơn vị</span>
                  <strong>Chưa liên kết nhà thuốc</strong>
                </div>
                <div className={styles.accountPermission}>
                  <ShieldCheck size={16} />
                  <span>Phiên đăng nhập đã được xác thực.</span>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  setAccountPanel(null);
                  setNotice("Cài đặt đã được áp dụng trong phiên làm việc này.");
                }}
              >
                <p className={styles.accountSettingsIntro}>
                  Chọn những cập nhật bạn muốn nhận trong giao diện điều phối.
                </p>
                <label className={styles.accountSettingOption}>
                  <span>
                    <strong>Cảnh báo lô gần hạn</strong>
                    <small>Nhắc khi thuốc sắp đến hạn sử dụng.</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={expiryNotifications}
                    onChange={(event) => setExpiryNotifications(event.target.checked)}
                  />
                </label>
                <label className={styles.accountSettingOption}>
                  <span>
                    <strong>Cập nhật điều chuyển</strong>
                    <small>Thông báo khi đề nghị điều chuyển thay đổi trạng thái.</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={transferNotifications}
                    onChange={(event) => setTransferNotifications(event.target.checked)}
                  />
                </label>
                <div className={styles.modalActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => setAccountPanel(null)}
                  >
                    Hủy
                  </button>
                  <button type="submit" className={styles.primaryButton}>
                    Lưu cài đặt
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
