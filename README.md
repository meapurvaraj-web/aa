# Labor Attendance Online

This is the online/shared version of the attendance app. Everyone who opens the same deployed URL will use the same attendance data.

## Run Locally

```bash
node server.js
```

Open:

```text
http://localhost:4173
```

## Optional PIN

Set `APP_PIN` before starting the server:

```bash
APP_PIN=1234 node server.js
```

When the app opens, it will ask for this PIN.

## Recommended Deploy: Render

Render is a simple Node.js hosting service. It gives you a public app URL and can attach a persistent disk for the attendance database.

1. Upload this folder to a GitHub repository.
2. Go to `https://render.com`.
3. Click `New` > `Web Service`.
4. Connect your GitHub repository.
5. Use these settings:

```text
Build Command: npm install
Start Command: npm start
```

6. Add environment variables:

```text
APP_PIN=your-private-pin
DATA_FILE=/var/data/attendance.json
```

7. Add a persistent disk:

```text
Mount Path: /var/data
Size: 1 GB
```

After deployment, Render gives you a public URL like:

```text
https://your-app-name.onrender.com
```

Share that URL with your site supervisor or labor attendance person. Everyone using that same URL will see the same shared attendance data.
