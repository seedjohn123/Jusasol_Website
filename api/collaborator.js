import Busboy from 'busboy';
import { sendCollaboratorMail } from '../src/server/send-collaborator-mail.mjs';

export const config = {
  api: { bodyParser: false },
};

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export default function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ status: 'error' });
    return;
  }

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
  parser.on('error', () => {
    if (!res.headersSent) res.status(400).json({ status: 'error' });
  });
  parser.on('finish', async () => {
    try {
      await sendCollaboratorMail(fields, file);
      res.status(200).json({ status: 'ok' });
    } catch (error) {
      const statusCode = Number(error.statusCode) || 500;
      if (!res.headersSent) res.status(statusCode).json({ status: 'error' });
    }
  });

  req.pipe(parser);
}
