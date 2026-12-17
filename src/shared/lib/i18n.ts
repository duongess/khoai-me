import type { BilingualText, Language } from "@/entities/profile/model/types";

export function t(value: Partial<BilingualText> | undefined, language: Language): string {
  return [value?.[language], value?.en, value?.vi].find((text) => text?.trim()) ?? "";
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
    searchAll: "Tìm trong toàn bộ bản đồ...", noResults: "Không tìm thấy nút nào",
    details: "Chi tiết", expand: "Mở nhánh", collapse: "Thu nhánh",
    copyLink: "Sao chép liên kết", copied: "Đã sao chép", rootHint: "Di chuột hoặc chạm để xem liên kết",
    exploreTree: "Khám phá bản đồ", listIntro: "Tất cả nhánh và nút trong một danh sách dễ đọc.",
    openGraph: "Xem trên đồ thị", allNodes: "Tất cả nút", nodeType: "Loại nút",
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
    searchAll: "Search the whole map...", noResults: "No nodes found",
    details: "Details", expand: "Expand branch", collapse: "Collapse branch",
    copyLink: "Copy link", copied: "Copied", rootHint: "Hover or tap to see links",
    exploreTree: "Explore the map", listIntro: "Every branch and node in a readable list.",
    openGraph: "View on graph", allNodes: "All nodes", nodeType: "Node type",
    status: { live: "Completed", building: "In progress", archive: "Archived" },
  },
};
