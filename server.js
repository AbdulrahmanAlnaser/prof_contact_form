// Lightweight Express server to forward contact form submissions to Linear
// Keep your Linear API key on the server side. Do NOT expose it to the browser.

const express = require('express');
const fetch = require('node-fetch');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Basic hardening
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));

// Serve static files (your existing HTML/CSS) from current folder
app.use(express.static(path.join(__dirname)));

// Health check
app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Create Linear issue endpoint
app.post('/api/linear/issue', async (req, res) => {
  try {
    const { firstName, lastName, email, phone, subject, message } = req.body || {};

    if (!firstName || !lastName || !email || !subject || !message) {
      return res.status(400).json({ message: 'Missing required fields.' });
    }

    const apiKey = process.env.LINEAR_API_KEY;
    const teamId = process.env.LINEAR_TEAM_ID; // required: set in .env
    const labelIds = (process.env.LINEAR_LABEL_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (!apiKey) return res.status(500).json({ message: 'Server not configured: LINEAR_API_KEY missing.' });
    if (!teamId) return res.status(500).json({ message: 'Server not configured: LINEAR_TEAM_ID missing.' });

    const title = `[Contact] ${subject} — ${firstName} ${lastName}`.slice(0, 80);
    const description = [
      `Name: ${firstName} ${lastName}`,
      `Email: ${email}`,
      phone ? `Phone: ${phone}` : null,
      `Subject: ${subject}`,
      '',
      'Message:',
      message,
    ]
      .filter(Boolean)
      .join('\n');

    const query = `
      mutation CreateIssue($input: IssueCreateInput!) {
        issueCreate(input: $input) {
          success
          issue { id identifier url title }
        }
      }
    `;

    const input = {
      title,
      description,
      teamId,
      labelIds: labelIds.length ? labelIds : undefined,
      priority: 0,
    };

    const r = await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ query, variables: { input } }),
    });

    const json = await r.json();
    if (!r.ok || json.errors) {
      const message = json?.errors?.map((e) => e.message).join('; ') || `Linear API error (${r.status})`;
      return res.status(502).json({ message });
    }

    const issue = json?.data?.issueCreate?.issue || null;
    return res.status(201).json({ ok: true, issue });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Unexpected server error.' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
