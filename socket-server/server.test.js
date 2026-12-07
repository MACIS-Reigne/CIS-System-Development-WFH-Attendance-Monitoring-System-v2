import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { io as connect } from "socket.io-client";
import { createNotificationServer } from "./server.js";

const origin = "http://localhost:4621";
const secret = "test-internal-secret";
let backend;
let socketServer;
let backendUrl;
let socketUrl;
const clients = [];

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

async function client(token, extraAuth = {}) {
  const socket = connect(socketUrl, {
    autoConnect: false,
    transports: ["websocket"],
    extraHeaders: { Origin: origin },
    auth: { token, ...extraAuth },
    timeout: 2000,
    reconnection: false,
  });
  clients.push(socket);
  const outcome = new Promise((resolve) => {
    socket.once("connect", () => resolve("connected"));
    socket.once("connect_error", (error) => resolve(error.message));
  });
  socket.connect();
  return { socket, outcome: await outcome };
}

before(async () => {
  backend = createServer((request, response) => {
    const employeeNo = {
      "Bearer requestor-a": "1001",
      "Bearer requestor-b": "2002",
    }[request.headers.authorization];
    response.writeHead(employeeNo ? 200 : 401, { "Content-Type": "application/json" });
    response.end(JSON.stringify(employeeNo ? { data: { profile: { employee_no: employeeNo } } } : {}));
  });
  backendUrl = await listen(backend);
  socketServer = createNotificationServer({ backendUrl, frontendOrigin: origin, secret });
  socketUrl = await listen(socketServer.httpServer);
});

after(async () => {
  clients.forEach((socket) => socket.disconnect());
  await new Promise((resolve) => socketServer.io.close(resolve));
  await new Promise((resolve) => backend.close(resolve));
});

test("authenticates sockets and delivers each approval only to its requestor", async () => {
  const first = await client("requestor-a", { employeeNo: "2002" });
  const second = await client("requestor-b");
  const invalid = await client("invalid-token");
  assert.equal(first.outcome, "connected");
  assert.equal(second.outcome, "connected");
  assert.equal(invalid.outcome, "Unauthorized");

  const firstEvent = new Promise((resolve) => first.socket.once("approval-notification", resolve));
  let secondReceived = false;
  second.socket.on("approval-notification", () => { secondReceived = true; });

  const denied = await fetch(`${socketUrl}/internal/notifications`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Socket-Secret": "wrong" },
    body: JSON.stringify({ employee_no: "1001", notification_id: 7 }),
  });
  assert.equal(denied.status, 403);

  const published = await fetch(`${socketUrl}/internal/notifications`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Socket-Secret": secret },
    body: JSON.stringify({ employee_no: "1001", notification_id: 7 }),
  });
  assert.equal(published.status, 202);
  assert.deepEqual(await firstEvent, { id: 7 });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(secondReceived, false);
});
