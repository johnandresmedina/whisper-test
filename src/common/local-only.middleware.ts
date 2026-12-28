import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';

// Other websites open in the same browser must not be able to reach this server.
function localOnly(req: NodeRequest, res: NodeResponse, next: () => void) {
  const { host = '', origin } = req.headers;
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (origin && origin !== `http://${host}`)) {
    res.status(403).json({ message: 'This app only answers this computer.' });
    return;
  }

  res.setHeader('cache-control', 'no-store');
  res.setHeader(
    'content-security-policy',
    "default-src 'self'; media-src blob:; img-src 'self' data:; frame-ancestors 'none'",
  );

  next();
}

export { localOnly };
