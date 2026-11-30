const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const MAX_RESUME_SIZE = 5 * 1024 * 1024;
const RESUME_UPLOAD_DIR = process.env.RESUME_UPLOAD_DIR
    ? path.resolve(process.env.RESUME_UPLOAD_DIR)
    : path.resolve(__dirname, '..', 'uploads', 'resumes');

fs.mkdirSync(RESUME_UPLOAD_DIR, { recursive: true, mode: 0o700 });
if (process.platform !== 'win32') {
    fs.chmodSync(RESUME_UPLOAD_DIR, 0o700);
}

const storage = multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, RESUME_UPLOAD_DIR),
    filename: (_req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        callback(null, `${crypto.randomUUID()}${extension}`);
    }
});

async function isDocxArchive(filePath) {
    // Inspect the ZIP directory without extracting untrusted archive contents.
    const archive = await fs.promises.readFile(filePath);
    const minimumEndRecordSize = 22;
    const maximumCommentLength = 0xffff;
    const searchStart = Math.max(0, archive.length - minimumEndRecordSize - maximumCommentLength);
    let endRecord = -1;

    for (let offset = archive.length - minimumEndRecordSize; offset >= searchStart; offset -= 1) {
        if (archive.readUInt32LE(offset) === 0x06054b50) {
            endRecord = offset;
            break;
        }
    }

    if (endRecord < 0 || endRecord + minimumEndRecordSize > archive.length) {
        return false;
    }

    const entryCount = archive.readUInt16LE(endRecord + 10);
    const directorySize = archive.readUInt32LE(endRecord + 12);
    let offset = archive.readUInt32LE(endRecord + 16);
    const directoryEnd = offset + directorySize;
    if (directoryEnd > endRecord || entryCount === 0xffff) {
        return false;
    }

    const entries = new Set();
    for (let entry = 0; entry < entryCount; entry += 1) {
        if (offset + 46 > directoryEnd || archive.readUInt32LE(offset) !== 0x02014b50) {
            return false;
        }

        const nameLength = archive.readUInt16LE(offset + 28);
        const extraLength = archive.readUInt16LE(offset + 30);
        const commentLength = archive.readUInt16LE(offset + 32);
        const nameStart = offset + 46;
        const entryEnd = nameStart + nameLength + extraLength + commentLength;
        if (entryEnd > directoryEnd) {
            return false;
        }

        entries.add(archive.toString('utf8', nameStart, nameStart + nameLength));
        offset = entryEnd;
    }

    return entries.has('[Content_Types].xml') && entries.has('word/document.xml');
}

const upload = multer({
    storage,
    limits: {
        fileSize: MAX_RESUME_SIZE,
        files: 1,
        fields: 1,
        parts: 2,
        fieldSize: 5000
    },
    fileFilter: (_req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        const mimeType = file.mimetype.toLowerCase();
        const isPdf = extension === '.pdf'
            && ['application/pdf', 'application/octet-stream'].includes(mimeType);
        const isDocx = extension === '.docx'
            && [
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'application/zip',
                'application/octet-stream'
            ].includes(mimeType);

        if (!isPdf && !isDocx) {
            const error = new Error('Resume must be a PDF or DOCX file.');
            error.statusCode = 400;
            return callback(error);
        }

        return callback(null, true);
    }
});

async function removeUploadedFile(file) {
    if (!file?.path) {
        return;
    }

    try {
        await fs.promises.unlink(file.path);
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error;
        }
    }
}

function validateResumeSignature(req, res, next) {
    if (!req.file) {
        return next();
    }

    (async () => {
        const handle = await fs.promises.open(req.file.path, 'r');
        let signature;
        try {
            signature = Buffer.alloc(8);
            const { bytesRead } = await handle.read(signature, 0, signature.length, 0);
            signature = signature.subarray(0, bytesRead);
        } finally {
            await handle.close();
        }

        const extension = path.extname(req.file.originalname).toLowerCase();
        const isPdf = extension === '.pdf' && signature.subarray(0, 5).toString() === '%PDF-';
        const isZip = extension === '.docx'
            && signature.length >= 4
            && signature[0] === 0x50
            && signature[1] === 0x4b
            && signature[2] === 0x03
            && signature[3] === 0x04;

        const isDocx = isZip && await isDocxArchive(req.file.path);
        if (!isPdf && !isDocx) {
            const error = new Error('The uploaded file content does not match a PDF or DOCX file.');
            error.statusCode = 400;
            throw error;
        }
    })()
        .then(() => next())
        .catch(async (error) => {
            try {
                await removeUploadedFile(req.file);
            } catch (cleanupError) {
                return next(cleanupError);
            }
            return next(error);
        });
}

module.exports = {
    MAX_RESUME_SIZE,
    RESUME_UPLOAD_DIR,
    uploadResume: upload.single('resume'),
    validateResumeSignature,
    removeUploadedFile
};
