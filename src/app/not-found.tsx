import { redirect } from 'next/navigation';

// Giữ hành vi cũ: đường dẫn không tồn tại → về trang chủ.
export default function NotFound() {
  redirect('/');
}
