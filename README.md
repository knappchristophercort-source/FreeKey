# FreeKey

A free public API key generator for low-income computer enthusiasts who can't afford expensive subscriptions.

## Quick Start

### Prerequisites
- Node.js (v14 or higher)

### Setup

1. Clone the repository:
```bash
git clone https://github.com/knappchristophercort-source/FreeKey.git
cd FreeKey
```

2. Install dependencies:
```bash
npm install
```

3. Run the server:
```bash
npm start
```

4. Open your browser and visit:
```
http://localhost:3000
```

## API Endpoints

### Health Check
```
GET /api/health
```
Response:
```json
{
  "ok": true,
  "service": "FreeKey API",
  "date": "2026-07-22T10:30:00.000Z"
}
```

### Request an API Key
```
POST /api/request-key
Content-Type: application/json

{
  "name": "Your Name",
  "email": "optional@email.com",
  "useCase": "I want to use this for learning web development"
}
```

Response (201 Created):
```json
{
  "message": "API key issued",
  "apiKey": "freekey_abc12345def67890",
  "createdAt": "2026-07-22T10:30:00.000Z"
}
```

### Error Response (400 Bad Request)
```json
{
  "error": "name and useCase are required"
}
```

## Features

- ✨ Simple web form to request API keys
- 🔑 Auto-generated unique API keys
- 💾 JSON file-based storage (no database required)
- 📱 Mobile-friendly responsive design
- 🚀 Easy to deploy and extend

## Project Structure

```
FreeKey/
├── server.js          # Express backend
├── public/
│   ├── index.html     # Frontend form
│   ├── app.js         # Frontend logic
│   └── styles.css     # Styling
├── data/
│   └── keys.json      # API keys storage
├── package.json
├── .gitignore
└── README.md
```

## Next Steps

- Add email verification
- Implement rate limiting to prevent abuse
- Add key revocation/invalidation
- Switch to a proper database (PostgreSQL, MongoDB, etc.)
- Deploy to Render, Railway, or Fly.io

## License

MIT
