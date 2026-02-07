const http = require('http')

const TARGET_PORT = parseInt(process.env.TARGET_PORT, 10)
const SANDBOX_SUBDOMAIN = process.env.SANDBOX_SUBDOMAIN || ''
const LISTEN_PORT = 3000

const V0_RUNTIME = `(function () {
  var symbol = Symbol.for('__v0_runtime_injected');
  if (window[symbol]) return;
  window[symbol] = true;

  function sendToParent(data) {
    window.parent.postMessage(
      Object.assign({ __v0_remote__: 1 }, data),
      '*'
    );
  }

  sendToParent({
    type: 'page_ready',
    url: window.location.href,
  });

  var currHref = '';
  function onLocationChange() {
    if (currHref !== document.location.href) {
      currHref = document.location.href;
      sendToParent({
        type: 'location_change',
        href: currHref,
        canGoForward: window.navigation && window.navigation.canGoForward,
        canGoBack: window.navigation && window.navigation.canGoBack,
      });
    }
  }

  var observer = new MutationObserver(onLocationChange);
  observer.observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });
  onLocationChange();

  window.addEventListener('popstate', onLocationChange);
  window.addEventListener('hashchange', onLocationChange);

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || typeof data !== 'object' || !data.__v0_remote__) {
      return;
    }

    switch (data.type) {
      case 'navigate_back':
        window.history.back();
        break;
      case 'navigate_forward':
        window.history.forward();
        break;
      case 'navigate_to':
        window.location.href = data.href;
        break;
    }
  });

  function onLoad() {
    sendToParent({
      type: 'app_navigation_state',
      loading: false,
    });
  }
  window.addEventListener('load', onLoad);
  if (document.readyState === 'complete') {
    onLoad();
  }

  var cookieDesc =
    Object.getOwnPropertyDescriptor(Document.prototype, 'cookie') ||
    Object.getOwnPropertyDescriptor(HTMLDocument.prototype, 'cookie');
  if (
    cookieDesc &&
    cookieDesc.configurable &&
    cookieDesc.get &&
    cookieDesc.set
  ) {
    Object.defineProperty(document, 'cookie', {
      get: function() {
        return cookieDesc.get.call(document);
      },
      set: function(val) {
        var safeVal = val.replace(/;\\s*SameSite=(Lax|Strict|None)/gi, '');
        safeVal += '; SameSite=None';
        if (!safeVal.includes('Secure')) {
          safeVal += '; Secure';
        }
        cookieDesc.set.call(document, safeVal);
      },
    });
  }

  var SANDBOX_SUBDOMAIN = '${SANDBOX_SUBDOMAIN}';
  if (SANDBOX_SUBDOMAIN) {
    var OriginalWebSocket = window.WebSocket;
    window.WebSocket = function(url, protocols) {
      var u = new URL(typeof url === 'string' ? url : url.toString(), window.location.href);

      var isSameOrigin = u.hostname === window.location.hostname;
      if (!isSameOrigin) {
        return new OriginalWebSocket(url, protocols);
      }

      u.protocol = 'wss:';
      u.hostname = SANDBOX_SUBDOMAIN + '.vercel.run';
      u.port = '';

      return new OriginalWebSocket(u.toString(), protocols);
    };
    window.WebSocket.prototype = OriginalWebSocket.prototype;
    window.WebSocket.CONNECTING = OriginalWebSocket.CONNECTING;
    window.WebSocket.OPEN = OriginalWebSocket.OPEN;
    window.WebSocket.CLOSING = OriginalWebSocket.CLOSING;
    window.WebSocket.CLOSED = OriginalWebSocket.CLOSED;
  }
})();`

if (!TARGET_PORT || isNaN(TARGET_PORT)) {
  console.error(
    '[v0-proxy] ERROR: TARGET_PORT environment variable is required',
  )
  process.exit(1)
}

const RUNTIME_SCRIPT = '<script>' + V0_RUNTIME + '</script>'

const server = http.createServer((clientReq, clientRes) => {
  const headers = { ...clientReq.headers }
  headers.host = 'localhost:' + TARGET_PORT

  const options = {
    hostname: '127.0.0.1',
    port: TARGET_PORT,
    path: clientReq.url,
    method: clientReq.method,
    headers: headers,
  }

  const proxyReq = http.request(options, (proxyRes) => {
    const contentType = proxyRes.headers['content-type'] || ''
    const isHtml = contentType.includes('text/html')

    if (isHtml) {
      const newHeaders = { ...proxyRes.headers }
      delete newHeaders['content-length']
      delete newHeaders['content-encoding']
      clientRes.writeHead(proxyRes.statusCode, newHeaders)

      let isRuntimeInjected = false
      let trailingBuffer = ''

      proxyRes.on('data', (chunk) => {
        if (isRuntimeInjected) {
          clientRes.write(chunk)
          return
        }

        let text = trailingBuffer + chunk.toString()
        trailingBuffer = ''

        if (text.includes('</head>')) {
          text = text.replace('</head>', RUNTIME_SCRIPT + '</head>')
          isRuntimeInjected = true
          clientRes.write(text)
        } else if (text.includes('</body>')) {
          text = text.replace('</body>', RUNTIME_SCRIPT + '</body>')
          isRuntimeInjected = true
          clientRes.write(text)
        } else {
          // Buffer trailing chars in case </head> or </body> spans chunks
          const bufferSize = 10
          if (text.length > bufferSize) {
            clientRes.write(text.slice(0, -bufferSize))
            trailingBuffer = text.slice(-bufferSize)
          } else {
            trailingBuffer = text
          }
        }
      })

      proxyRes.on('end', () => {
        if (trailingBuffer) {
          clientRes.write(trailingBuffer)
        }
        if (!isRuntimeInjected) {
          clientRes.write(RUNTIME_SCRIPT)
        }
        clientRes.end()
      })
    } else {
      clientRes.writeHead(proxyRes.statusCode, proxyRes.headers)
      proxyRes.pipe(clientRes)
    }
  })

  proxyReq.on('error', (err) => {
    console.error('[v0-proxy] Proxy request error:', err.message)
    if (!clientRes.headersSent) {
      clientRes.writeHead(502)
    }
    clientRes.end('Bad Gateway')
  })

  clientReq.pipe(proxyReq)
})

server.on('upgrade', (clientReq, clientSocket, head) => {
  const net = require('net')

  const targetSocket = net.connect(TARGET_PORT, '127.0.0.1', () => {
    const headers = []
    headers.push(clientReq.method + ' ' + clientReq.url + ' HTTP/1.1')

    for (const [key, value] of Object.entries(clientReq.headers)) {
      if (key.toLowerCase() === 'host') {
        headers.push('Host: localhost:' + TARGET_PORT)
      } else {
        headers.push(key + ': ' + value)
      }
    }

    targetSocket.write(headers.join('\r\n') + '\r\n\r\n')
    if (head.length > 0) {
      targetSocket.write(head)
    }

    targetSocket.pipe(clientSocket)
    clientSocket.pipe(targetSocket)
  })

  targetSocket.on('error', (err) => {
    console.error('[v0-proxy] WebSocket proxy error:', err.message)
    clientSocket.destroy()
  })

  clientSocket.on('error', (err) => {
    if (err.code !== 'ECONNRESET') {
      console.error('[v0-proxy] Client socket error:', err.message)
    }
    targetSocket.destroy()
  })
})

server.on('error', (err) => {
  console.error('[v0-proxy] Server error:', err.message)
  process.exit(1)
})

server.listen(LISTEN_PORT, '0.0.0.0', () => {
  console.log(
    '[v0-proxy] HTTP proxy forwarding ' +
      LISTEN_PORT +
      ' -> ' +
      TARGET_PORT +
      ' (with v0 runtime injection)',
  )
})
