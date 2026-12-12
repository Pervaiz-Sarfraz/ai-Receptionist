const { isIP } = require('node:net');

const IPV6_SUBNET = 56;

function ipv6Groups(ip) {
  const canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  const compressed = canonical.split('::');
  let groups;

  if (compressed.length === 2) {
    const left = compressed[0] ? compressed[0].split(':') : [];
    const right = compressed[1] ? compressed[1].split(':') : [];
    const zeroCount = 8 - left.length - right.length;
    if (zeroCount < 1) return null;
    groups = [...left, ...Array(zeroCount).fill('0'), ...right];
  } else {
    groups = canonical.split(':');
  }

  if (groups.length !== 8) return null;
  const values = groups.map((group) => Number.parseInt(group, 16));
  return values.every((group) => Number.isInteger(group) && group >= 0 && group <= 0xffff)
    ? values
    : null;
}

function normalizeIpv6(ip, ipKeyGenerator) {
  if (typeof ipKeyGenerator === 'function') {
    const key = ipKeyGenerator(ip);
    if (typeof key === 'string' && key.length > 0) return key;
  }

  const groups = ipv6Groups(ip);
  if (!groups) return null;

  // IPv4-mapped IPv6 addresses should share a key with the corresponding IPv4 address.
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join('.');
  }

  // express-rate-limit's default IPv6 subnet is /56. Its ipKeyGenerator helper
  // is not exported by the installed 7.5.1 release, so retain that grouping here.
  const firstThree = groups.slice(0, 3).map((group) => group.toString(16));
  const fourth = (groups[3] & 0xff00).toString(16);
  return `${[...firstThree, fourth, '0', '0', '0', '0'].join(':')}/${IPV6_SUBNET}`;
}

function normalizeIp(ip, ipKeyGenerator) {
  if (typeof ip !== 'string') return null;
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version === 6) {
    try {
      return normalizeIpv6(ip, ipKeyGenerator);
    } catch {
      return null;
    }
  }
  return null;
}

function getRateLimitKey(request, { workerMode = false, ipKeyGenerator } = {}) {
  // In Workers, only use Cloudflare's ingress IP header. Do not trust X-Forwarded-For.
  const ip = workerMode
    ? (typeof request.get === 'function'
      ? request.get('cf-connecting-ip')
      : request.headers?.['cf-connecting-ip'])
    : request.ip;

  // A shared key keeps rate limiting fail-closed if an address is unavailable or malformed.
  return normalizeIp(ip, ipKeyGenerator) || 'unknown';
}

module.exports = { getRateLimitKey, normalizeIp };
