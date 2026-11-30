const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const modelsDirectory = path.resolve(__dirname, '../models');
const modelFiles = fs.readdirSync(modelsDirectory)
    .filter((file) => file.endsWith('.js'))
    .sort();

for (const file of modelFiles) {
    require(path.join(modelsDirectory, file));
}

async function initializeCollections() {
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is not configured.');
    }

    try {
        await mongoose.connect(process.env.MONGO_URI);
        const db = mongoose.connection.db;

        for (const modelName of mongoose.modelNames()) {
            const model = mongoose.model(modelName);
            const collectionName = model.collection.collectionName;

            try {
                await db.createCollection(collectionName);
            } catch (error) {
                if (error.code !== 48 && error.codeName !== 'NamespaceExists') {
                    throw error;
                }
            }

            await model.syncIndexes();
            console.log(`Initialized ${modelName} (${collectionName}).`);
        }
    } finally {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect();
        }
    }
}

if (require.main === module) {
    initializeCollections().catch((error) => {
        console.error('Failed to initialize MongoDB collections:', error);
        process.exitCode = 1;
    });
}

module.exports = initializeCollections;
