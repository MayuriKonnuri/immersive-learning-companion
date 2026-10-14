const mongoose = require('mongoose')

/**
 * GridFS bucket for uploaded materials (default bucket name "fs", so Atlas
 * shows the collections fs.files and fs.chunks). Created on first use, after
 * the database connection exists.
 *
 * This is also the seam for the future RAG pipeline: given a Material
 * document, getBucket().openDownloadStream(material.fileId) streams its bytes.
 */
let bucket = null

const getBucket = () => {
  if (!bucket) {
    bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db)
  }
  return bucket
}

module.exports = { getBucket }
