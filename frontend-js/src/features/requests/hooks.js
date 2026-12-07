import useSWR from "swr";
import { fetchWfhRequests } from "./api";

export function useWfhRequests(search, filters, sorting, page, perPage, department = "", scope) {
  return useSWR(
    [
      "/api/requests",
      search,
      filters,
      sorting?.id,
      sorting?.desc,
      page,
      perPage,
      department,
      scope,
    ],
    ([
      ,
      query,
      columnFilters,
      sortId,
      sortDesc,
      currentPage,
      pageSize,
      selectedDepartment,
      selectedScope,
    ]) =>
      fetchWfhRequests(
        query,
        columnFilters,
        { id: sortId, desc: sortDesc },
        currentPage,
        pageSize,
        selectedDepartment,
        selectedScope,
      ),
  );
}
