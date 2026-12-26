// Keep browser credentials scoped to the configured archive service.
import axios from 'axios';

const LOCAL_API_URL = 'http://127.0.0.1:8000';
export const API_URL = (import.meta.env.VITE_API_BASE_URL ??
  import.meta.env.VITE_API_URL ??
  (import.meta.env.PROD ? 'https://code-arch-api.vercel.app' : LOCAL_API_URL)).replace(/\/+$/, '');

export const archiveClient = axios.create({ baseURL: API_URL, timeout: 55000 });
const keyName = 'code-archive.access.v1:' + API_URL;

archiveClient.interceptors.request.use((config) => {
  if (!API_URL.startsWith('https://')) return config;
  let key: string | null;
  try {
    key = localStorage.getItem(keyName);
    if (!key) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      key = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(keyName, key);
    }
  } catch {
    throw new Error('Browser storage required');
  }
  config.headers.Authorization = 'Bearer ' + key;
  return config;
});
