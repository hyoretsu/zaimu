// Runtime configuration of the web image. The deployment replaces this file (Kubernetes ConfigMap or compose
// bind mount); native apps keep it empty and use the VITE_* values inlined at build time.
window.__APP_CONFIG__ = {};
