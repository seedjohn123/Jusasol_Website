import Busboy from 'busboy';
import { loadEnv } from 'vite';
import { sendCollaboratorMail } from './send-collaborator-mail.mjs';

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export default function collaboratorDevPlugin() {
  return {
    name: 'collaborator-mail-endpoint',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      for (const key of ['SMTP_USER', 'SMTP_PASS', 'SMTP_HOST', 'SMTP_PORT', 'COLLABORATOR_TO']) {
        if (env[key]) process.env[key] = env[key];
      }

      server.middlewares.use(async (req, res, next) => {
        const path = (req.url || '').split('?')[0];
        if (req.method !== 'POST' || path !== '/api/collaborator') {
          next();
          return;
        }

        try {
          const { fields, file } = await parseMultipart(req);
          await sendCollaboratorMail(fields, file);
          sendJson(res, 200, { status: 'ok' });
        } catch (error) {
          const statusCode = Number(error.statusCode) || 500;
          if (statusCode >= 500) {
            console.error('[collaborator-form] Mail delivery failed.');
          }
          sendJson(res, statusCode, { status: 'error' });
        }
      });
    },
  };
}

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const parser = Busboy({
      headers: req.headers,
      limits: { files: 1, fileSize: MAX_RESUME_BYTES, fields: 20, fieldSize: 10_000 },
    });
    const fields = {};
    let file = null;

    parser.on('field', (name, value) => {
      fields[name] = value;
    });
    parser.on('file', (name, stream, info) => {
      if (name !== 'resume') {
        stream.resume();
        return;
      }
      const chunks = [];
      let tooBig = false;
      stream.on('limit', () => {
        tooBig = true;
      });
      stream.on('data', (chunk) => {
        if (!tooBig) chunks.push(chunk);
      });
      stream.on('end', () => {
        file = {
          filename: info.filename || '',
          mimeType: info.mimeType || '',
          buffer: tooBig ? Buffer.alloc(0) : Buffer.concat(chunks),
          tooBig,
        };
      });
    });
    parser.on('error', reject);
    parser.on('finish', () => resolve({ fields, file }));
    req.pipe(parser);
  });
}

function sendJson(res, statusCode, body) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}
