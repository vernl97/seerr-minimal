import { BlockList, isIPv4 } from 'node:net';

const privateRanges = new BlockList();
privateRanges.addSubnet('127.0.0.0', 8, 'ipv4');
privateRanges.addSubnet('10.0.0.0', 8, 'ipv4');
privateRanges.addSubnet('172.16.0.0', 12, 'ipv4');
privateRanges.addSubnet('192.168.0.0', 16, 'ipv4');
privateRanges.addSubnet('169.254.0.0', 16, 'ipv4');
privateRanges.addAddress('::1', 'ipv6');
privateRanges.addSubnet('fc00::', 7, 'ipv6');
privateRanges.addSubnet('fe80::', 10, 'ipv6');

const isPrivate = (addr: string): boolean => {
  const v4 = addr.startsWith('::ffff:') ? addr.slice(7) : addr;
  if (isIPv4(v4)) {
    return privateRanges.check(v4, 'ipv4');
  }
  try {
    return privateRanges.check(addr, 'ipv6');
  } catch {
    return false;
  }
};

/**
 * Express `trust proxy` function: trusts exactly one hop, and only when the
 * socket peer is on a private network (the reverse proxy). `req.ip` is then
 * the address that proxy appended to X-Forwarded-For, so a client can't pick
 * its own IP with a forged header, not even from a private LAN address.
 */
export const trustReverseProxy = (addr: string, i: number): boolean =>
  i === 0 && isPrivate(addr);
