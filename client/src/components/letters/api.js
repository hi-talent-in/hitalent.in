import axios from "axios";

const base = () => import.meta.env.VITE_BACKEND_API;
const headers = () => ({ Authorization: localStorage.getItem("accessToken") });

export const api = {
  get: (path, config = {}) =>
    axios.get(`${base()}${path}`, { headers: headers(), ...config }),
  post: (path, data) => axios.post(`${base()}${path}`, data, { headers: headers() }),
  patch: (path, data) => axios.patch(`${base()}${path}`, data, { headers: headers() }),
  put: (path, data) => axios.put(`${base()}${path}`, data, { headers: headers() }),
};

export const errorText = (err) =>
  err?.response?.data?.details?.join(", ") ||
  err?.response?.data?.error ||
  err?.response?.data?.message ||
  err?.message ||
  "Something went wrong";

export const downloadPdf = async (letter) => {
  const res = await api.get(`/letters/${letter.id}/pdf`, { responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${letter.reference.replaceAll("/", "-")}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
};
