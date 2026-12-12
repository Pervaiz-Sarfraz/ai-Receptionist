function preservePrecompressedResponse(response, ResponseConstructor = globalThis.Response) {
  const contentEncoding = response.headers?.get('content-encoding');
  if (!contentEncoding || contentEncoding.trim().toLowerCase() === 'identity') return response;

  return new ResponseConstructor(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
    encodeBody: 'manual',
  });
}

module.exports = { preservePrecompressedResponse };
