GYM MANAGEMENT SYSTEM (HTML + CSS + JavaScript + Firebase)

DEMO MODE (quick start)
- Module scripts are blocked on file://, so open the project with a local server:
  VS Code "Live Server" extension, or run: python -m http.server 8000  -> http://localhost:8000
- Login: admin / admin123 (data is saved in the browser's localStorage)

FIREBASE MODE
1. Go to console.firebase.google.com, create a project and add a Web app (</>).
2. Build -> Firestore Database -> Create database.
3. Build -> Authentication -> Sign-in method -> enable Email/Password -> add an admin user.
4. Paste your firebaseConfig into firebase-config.js (replace null).
5. Firestore Rules (only logged-in users can access data):
   rules_version = '2';
   service cloud.firestore { match /databases/{database}/documents {
     match /{document=**} { allow read, write: if request.auth != null; } } }
6. Hosting: Firebase Hosting, GitHub Pages or Netlify.

CUSTOM PHOTOS
Put hero.jpg (dashboard banner) and login.jpg (login background) in the images folder.
