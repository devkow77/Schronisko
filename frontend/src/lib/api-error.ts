import axios from "axios";

export const getApiErrorMessage = (error: unknown, fallback: string) => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { msg?: unknown } | undefined;
    if (typeof data?.msg === "string" && data.msg.trim()) return data.msg;
  }

  return fallback;
};
