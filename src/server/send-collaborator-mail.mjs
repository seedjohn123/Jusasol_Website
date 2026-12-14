import nodemailer from 'nodemailer';

const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['pdf', 'doc', 'docx']);

export function collaboratorRecipient() {
  return process.env.COLLABORATOR_TO || 'KevinKoskela@jusasolllc.com';
}

export async function sendCollaboratorMail(fields, file) {
  const website = clean(fields.website);
  if (website) return;

  const firstName = clean(fields.firstName);
  const lastName = clean(fields.lastName);
  const email = clean(fields.email);
  const phone = clean(fields.phone);
  const linkedin = clean(fields.linkedin);
  const citizenship = clean(fields.citizenship);

  if (!firstName || !lastName || !email || !phone || !citizenship) {
    fail(400, 'Missing required fields.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail(400, 'Invalid email.');
  }
  if (citizenship !== 'Yes' && citizenship !== 'No') {
    fail(400, 'Invalid citizenship answer.');
  }
  if (linkedin && !/^https?:\/\/\S+$/i.test(linkedin)) {
    fail(400, 'Invalid LinkedIn URL.');
  }
  if (!file || !file.buffer?.length) {
    fail(400, 'Resume is required.');
  }
  if (file.tooBig || file.buffer.length > MAX_RESUME_BYTES) {
    fail(400, 'Resume is too large.');
  }

  const extension = file.filename.split('.').pop()?.toLowerCase() || '';
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    fail(400, 'Resume must be a PDF, DOC, or DOCX file.');
  }

  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || '';
  if (!user || !pass) {
    fail(500, 'Mail is not configured.');
  }

  const safeName = file.filename.replace(/[^A-Za-z0-9._-]/g, '_') || `resume.${extension}`;
  const fullName = `${firstName} ${lastName}`;
  const lines = [
    'New collaboration interest from the JUSASOL website.',
    '',
    `First name: ${firstName}`,
    `Last name: ${lastName}`,
    `Email: ${email}`,
    `Phone: ${phone}`,
    `LinkedIn: ${linkedin || 'not provided'}`,
    `Citizenship: ${citizenship}`,
    `Resume: ${safeName}`,
  ];

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'mail.privateemail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: false,
    requireTLS: true,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: user,
    to: collaboratorRecipient(),
    replyTo: headerSafe(email),
    subject: `Collaboration interest from ${headerSafe(fullName)}`,
    text: lines.join('\n'),
    attachments: [
      {
        filename: safeName,
        content: file.buffer,
        contentType: file.mimeType || undefined,
      },
    ],
  });
}

function clean(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function headerSafe(value) {
  return clean(value).slice(0, 200);
}

function fail(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}
