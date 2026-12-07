import axios from "@/lib/axios";

export async function createWfhRequest(payload) {
  const response = await axios.post("/api/requests", payload);
  return response.data.data;
}

export async function fetchGatepass() {
  const response = await axios.get("/api/requests/gatepass");
  return response.data.data;
}

export async function fetchWfhRequests(
  search,
  filters,
  sorting,
  page,
  perPage,
  department = "",
  scope,
) {
  const response = await axios.get("/api/requests", {
    params: {
      ...(search ? { search } : {}),
      ...(department ? { department } : {}),
      ...(scope ? { scope } : {}),
      filters,
      sort_by: sorting?.id ?? "transaction_date",
      sort_dir: sorting?.desc === false ? "asc" : "desc",
      page,
      per_page: perPage,
    },
  });

  return response.data.data;
}

export async function fetchCalendarSchedules({ from, to, department, mine }) {
  const response = await axios.get("/api/requests/calendar", {
    params: {
      from,
      to,
      ...(department ? { department } : {}),
      ...(mine ? { mine: 1 } : {}),
    },
  });

  return response.data.data;
}

export async function fetchAssignedApprovals(page = 1, filters = {}) {
  const response = await axios.get("/api/requests/approvals", {
    params: { page, ...filters },
  });
  return response.data.data;
}

export async function approveWfhRequest(transactionId, level) {
  const response = await axios.post(`/api/requests/${encodeURIComponent(transactionId)}/approve`, {
    level,
  });
  return response.data.data;
}

export async function approveWfhRequests(approvals) {
  const response = await axios.post("/api/requests/approvals/bulk", { approvals });
  return response.data.data;
}
