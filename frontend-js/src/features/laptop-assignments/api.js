import axios from "@/lib/axios";

export async function fetchLaptopAssignments() {
  const response = await axios.get("/api/laptop-assignments");
  return response.data.data;
}

export async function searchAssignmentUsers(search) {
  const response = await axios.get("/api/laptop-assignments/users", { params: { search } });
  return response.data.data;
}

export async function createLaptopAssignment(values) {
  const response = await axios.post("/api/laptop-assignments", values);
  return response.data.data;
}

export async function updateLaptopAssignment(original, values) {
  const response = await axios.put("/api/laptop-assignments", { ...values, original });
  return response.data.data;
}

export async function deleteLaptopAssignment(original) {
  await axios.delete("/api/laptop-assignments", { data: { original } });
}
