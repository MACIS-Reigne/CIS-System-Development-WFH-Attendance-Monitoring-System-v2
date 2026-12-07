import useSWR from "swr";
import { fetchAttendanceLogs, fetchTodayAttendance } from "./api";

export function useTodayAttendance() {
  return useSWR("/api/attendance/today", fetchTodayAttendance, {
    refreshInterval: 30_000,
    revalidateOnFocus: true,
  });
}

export function useAttendanceLogs(page, perPage, department, search, sorting, scope = "all") {
  return useSWR(
    ["/api/attendance/logs", page, perPage, department, search, sorting?.id, sorting?.desc, scope],
    ([, currentPage, pageSize, selectedDepartment, query, sortBy, sortDesc, selectedScope]) =>
      fetchAttendanceLogs(currentPage, pageSize, selectedDepartment, query, {
        id: sortBy,
        desc: sortDesc,
      }, selectedScope),
    { keepPreviousData: true },
  );
}
