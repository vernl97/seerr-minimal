export function getHostAndPort(): string {
  let host = process.env.HOST || 'localhost';
  // Only IPv6 literals contain a colon, and they need square brackets
  if (host.includes(':') && !host.startsWith('[')) {
    host = `[${host}]`;
  }

  const port = Number(process.env.PORT) || 5055;
  return `${host}:${port}`;
}
