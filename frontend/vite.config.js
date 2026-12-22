// Vite configuration
// Frontend runs on port 5173, backend API is expected at http://localhost:5000/api
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true, // allow access from other devices on the same network (useful for demo)
  },
  preview: {
    port: 5173,
  },
});
