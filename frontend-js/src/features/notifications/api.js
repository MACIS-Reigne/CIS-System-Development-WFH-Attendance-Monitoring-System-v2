import axios from "@/lib/axios";

export async function fetchNotifications(page = 1, perPage = 10) {
  const response = await axios.get("/api/notifications", {
    params: { page, per_page: perPage },
  });
  return response.data.data;
}

export async function markNotificationRead(id) {
  const response = await axios.post(`/api/notifications/${id}/read`);
  return response.data.data;
}

export async function markAllNotificationsRead() {
  const response = await axios.post("/api/notifications/read-all");
  return response.data.data;
}
