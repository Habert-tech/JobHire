// checkFiles.cjs — put this in your backend folder, then run:
//   node checkFiles.cjs            -> only shows what is missing
//   node checkFiles.cjs --create   -> also creates the missing files (empty)

const fs = require("fs");
const path = require("path");

// Files the jobPortal backend needs. An array means "either one is fine".
const expectedFiles = [
  "server.js",
  ".env",
  ".env.example",
  ".gitignore",
  "package.json",
  "config/db.js",
  "config/passport.js",
  ["models/User.js", "models/staff.js"],
  "models/Job.js",
  "models/Application.js",
  "models/Transaction.js",
  "controllers/authController.js",
  "controllers/jobController.js",
  "controllers/applicationController.js",
  "controllers/paymentController.js",
  "routes/authRoutes.js",
  "routes/jobRoutes.js",
  "routes/applicationRoutes.js",
  "routes/paymentRoutes.js",
  "middleware/authMiddleware.js",
  "middleware/errorMiddleware.js",
  "utils/sendEmail.js",
  "utils/generateToken.js",
  "utils/generateOtp.js",
  "utils/mpesa.js",
];

// Packages the backend needs
const expectedPackages = [
  "express",
  "mongoose",
  "dotenv",
  "cors",
  "jsonwebtoken",
  ["bcryptjs", "bcrypt"],
  "nodemailer",
  "passport",
  "passport-facebook",
  "axios",
  "nodemon",
];

const createMissing = process.argv.includes("--create");
let missingCount = 0;
let emptyCount = 0;

console.log("\n--- FILES ---");
for (const item of expectedFiles) {
  const options = Array.isArray(item) ? item : [item];
  const found = options.find((f) => fs.existsSync(path.join(__dirname, f)));

  if (found) {
    const size = fs.statSync(path.join(__dirname, found)).size;
    if (size === 0 && found !== ".gitignore") {
      emptyCount++;
      console.log("EMPTY    " + found + "  (exists, but no code yet)");
    } else {
      console.log("OK       " + found);
    }
  } else {
    missingCount++;
    console.log("MISSING  " + options.join("  or  "));
    if (createMissing) {
      const target = path.join(__dirname, options[0]);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, "");
      console.log("         -> created empty " + options[0]);
    }
  }
}

console.log("\n--- PACKAGES ---");
const pkg = require("./package.json");
const installed = { ...pkg.dependencies, ...pkg.devDependencies };
const missingPackages = expectedPackages
  .filter((p) => !(Array.isArray(p) ? p : [p]).some((name) => installed[name]))
  .map((p) => (Array.isArray(p) ? p[0] : p));

if (missingPackages.length === 0) {
  console.log("All packages are installed.");
} else {
  console.log("Missing packages. Run:");
  console.log("npm install " + missingPackages.join(" "));
}

console.log("\n--- SUMMARY ---");
console.log("Missing files: " + missingCount);
console.log("Empty files:   " + emptyCount);
