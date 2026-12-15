import type { BilingualText, Language } from "@/entities/profile/model/types";

export function t(value: BilingualText, language: Language): string {
  return value[language] || value.en || value.vi;
}

export const copy = {
  vi: {
    graph: "Đồ thị", classic: "Danh sách", search: "Tìm dự án, công nghệ...",
    all: "Tất cả", project: "Dự án", tech: "Công nghệ", note: "Ghi chú",
    explore: "Khám phá các kết nối", intro: "Một góc nhỏ về những gì tôi làm, học và xây dựng.",
    drag: "Kéo để di chuyển", scroll: "Cuộn để thu phóng", select: "Chọn một điểm để xem chi tiết",
    connections: "Kết nối", about: "Giới thiệu", projects: "Dự án nổi bật", timeline: "Hành trình",
    visit: "Mở liên kết", empty: "Không tìm thấy kết quả phù hợp.",
    clear: "Xóa tìm kiếm", back: "Quay lại đồ thị", open: "Xem chi tiết",
    status: { live: "Hoàn thành", building: "Đang phát triển", archive: "Lưu trữ" },
  },
  en: {
    graph: "Graph", classic: "List view", search: "Search projects, technologies...",
    all: "All", project: "Projects", tech: "Technology", note: "Notes",
    explore: "Explore the connections", intro: "A small map of what I make, learn, and build.",
    drag: "Drag to move", scroll: "Scroll to zoom", select: "Select a node to see the details",
    connections: "Connections", about: "About", projects: "Featured projects", timeline: "Journey",
    visit: "Open link", empty: "No matching results found.",
    clear: "Clear search", back: "Back to graph", open: "View details",
    status: { live: "Completed", building: "In progress", archive: "Archived" },
  },
};
