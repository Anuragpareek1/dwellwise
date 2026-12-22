# Run DwellWise on Windows

You need Python 3.11 or newer and Node.js 22 (LTS). Open two PowerShell windows.

## 1. Backend (window 1)

```powershell
cd dwellwise\backend
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The first start generates the demo data and trains the model (a few seconds).
Check it: http://127.0.0.1:8000/api/health should show `"status":"ok"`.
API docs: http://127.0.0.1:8000/docs

If PowerShell refuses to run Activate.ps1, run this once and try again:
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

## 2. Frontend (window 2)

```powershell
cd dwellwise\frontend
copy .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000

## If something goes wrong

- **The page says it can't reach the API, or shows an error.** Check the health link above
  first. `.env.local` must say `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000` (use 127.0.0.1, not
  localhost: on Windows "localhost" can point to the IPv6 address, which uvicorn doesn't listen
  on). Restart `npm run dev` after changing it.
- **"Internal Server Error" on localhost:3000.** The real reason is printed in window 2. Stop
  it with Ctrl+C, delete the `frontend\.next` folder, and run `npm run dev` again. If it
  persists, copy the red error lines from window 2.
- **An error from the API.** The reason is printed in window 1 and also shown on the page.

## Try this

1. Inventory: aging cars are at the top. Click the 2022 Toyota Camry (VIN DWDEMO0000000CAMR).
2. Read the one-line explanation, then tick fixes in the checklist and watch the What if panel.
3. Click the price position line to open the comparable cars (the evidence).
4. Open Fix queue, Stores and Model from the top menu.
