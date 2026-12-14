const backendUrl = process.env.DOSSIER_BACKEND_URL?.trim();
const backend = backendUrl ? URL.parse(backendUrl) : null;

if (backendUrl && (
  !backend || backend.protocol !== "https:" || backend.username || backend.password ||
  backend.pathname !== "/" || backend.search || backend.hash
)) {
  throw new Error("DOSSIER_BACKEND_URL must be the HTTPS origin of the FastAPI backend.");
}

export const config = {
  framework: "vite",
  installCommand: "npm ci",
  buildCommand: backend ? "npm run build" : "npm run build:demo",
  outputDirectory: backend ? "dist" : "dist-demo",
  rewrites: backend ? [{
    source: "/api/:path*",
    destination: `${backend.origin}/api/:path*`,
  }] : [],
};
