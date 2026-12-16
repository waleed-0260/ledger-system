
const net = require("node:net");
const tls = require("node:tls");

const host =
  "ep-mute-field-bd4azfvb.c-8.us-east-2.aws.neon.tech";

const addresses = [
  "77.112.129.102",
  "3.14.138.241",
  "3.142.41.151",
];

async function testConnection(ip) {
  console.log(`\nTesting ${ip}`);

  // Test raw TCP
  await new Promise((resolve) => {
    const socket = net.createConnection({
      host: ip,
      port: 5432,
      timeout: 10000,
    });

    socket.on("connect", () => {
      console.log("TCP: SUCCESS");
      socket.destroy();
      resolve();
    });

    socket.on("timeout", () => {
      console.log("TCP: TIMEOUT");
      socket.destroy();
      resolve();
    });

    socket.on("error", (err) => {
      console.log("TCP ERROR:", err.code);
      resolve();
    });
  });

  // Test TLS handshake using Neon hostname
  await new Promise((resolve) => {
    const socket = tls.connect({
      host: ip,
      port: 5432,
      servername: host,
      timeout: 10000,
      rejectUnauthorized: true,
    });

    socket.on("secureConnect", () => {
      console.log("TLS: SUCCESS");
      console.log("TLS VERSION:", socket.getProtocol());
      socket.destroy();
      resolve();
    });

    socket.on("timeout", () => {
      console.log("TLS: TIMEOUT");
      socket.destroy();
      resolve();
    });

    socket.on("error", (err) => {
      console.log("TLS ERROR:", err.message);
      resolve();
    });
  });
}

async function main() {
  for (const ip of addresses) {
    await testConnection(ip);
  }
}

main();
