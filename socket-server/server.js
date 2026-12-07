import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";

const eventName = "approval-notification";

function sameSecret(provided, expected) {
  if (typeof provided !== "string") return false;
  const actual = Buffer.from(provided);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

export function createNotificationServer({ backendUrl, frontendOrigin, secret }) {
  if (!backendUrl || !frontendOrigin || !secret) {
    throw new Error("SOCKET_BACKEND_API, SOCKET_FRONTEND_ORIGIN, and SOCKET_IO_SECRET are required.");
  }

  const httpServer = createServer(async (request, response) => {
    if (request.url !== "/internal/notifications" || request.method !== "POST") {
      response.writeHead(404).end();
      return;
    }

    if (!sameSecret(request.headers["x-socket-secret"], secret)) {
      response.writeHead(403).end();
      return;
    }

    try {
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 4096) {
          response.writeHead(413).end();
          return;
        }
      }
      const payload = JSON.parse(body);
      const employeeNo = String(payload.employee_no ?? "").trim();
      const notificationId = Number(payload.notification_id);
      if (!employeeNo || !Number.isSafeInteger(notificationId) || notificationId < 1) {
        response.writeHead(422).end();
        return;
      }

      io.to(`requestor:${employeeNo}`).emit(eventName, { id: notificationId });
      response.writeHead(202).end();
    } catch {
      response.writeHead(400).end();
    }
  });

  const io = new Server(httpServer, {
    cors: { origin: frontendOrigin, methods: ["GET", "POST"] },
    allowRequest: (request, callback) => {
      callback(null, request.headers.origin === frontendOrigin);
    },
  });

  async function verifiedEmployeeNo(token) {
    if (typeof token !== "string" || !token.trim()) return null;
    try {
      const response = await fetch(`${backendUrl.replace(/\/$/, "")}/api/auth/user`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) return undefined;
      const payload = await response.json();
      const employeeNo = payload?.data?.profile?.employee_no;
      return typeof employeeNo === "string" || typeof employeeNo === "number"
        ? String(employeeNo).trim() || null
        : null;
    } catch {
      return undefined;
    }
  }

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    const employeeNo = await verifiedEmployeeNo(token);
    if (!employeeNo) {
      next(new Error("Unauthorized"));
      return;
    }
    socket.data.employeeNo = employeeNo;
    socket.data.token = token;
    next();
  });

  io.on("connection", (socket) => {
    socket.join(`requestor:${socket.data.employeeNo}`);
    const recheck = setInterval(async () => {
      const currentEmployeeNo = await verifiedEmployeeNo(socket.data.token);
      if (currentEmployeeNo !== undefined && currentEmployeeNo !== socket.data.employeeNo) {
        socket.disconnect(true);
      }
    }, 5 * 60 * 1000);
    recheck.unref();
    socket.on("disconnect", () => clearInterval(recheck));
  });

  return { httpServer, io };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.SOCKET_PORT ?? 4622);
  const host = process.env.SOCKET_HOST ?? "127.0.0.1";
  const { httpServer } = createNotificationServer({
    backendUrl: process.env.SOCKET_BACKEND_API,
    frontendOrigin: process.env.SOCKET_FRONTEND_ORIGIN,
    secret: process.env.SOCKET_IO_SECRET,
  });
  httpServer.listen(port, host, () => {
    console.log(`Approval notifications listening on ${host}:${port}`);
  });
}
