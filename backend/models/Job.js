const mongoose = require('mongoose');
const { isHttpUrl } = require('../utils/urlValidation');
const {
  EMPLOYMENT_TYPES,
  JOB_TYPE_VALUES
} = require('../utils/jobEmploymentTypes');

const WORK_MODES = Object.freeze(['on-site', 'remote', 'hybrid']);
const EXPERIENCE_LEVELS = Object.freeze([
  'any',
  'entry',
  'junior',
  'mid',
  'senior',
  'lead',
  'executive'
]);
const EDUCATION_LEVELS = Object.freeze([
  'any',
  'none',
  'primary',
  'secondary',
  'certificate',
  'diploma',
  'bachelors',
  'masters',
  'doctorate'
]);

const remoteEligibilitySchema = new mongoose.Schema({
  scope: {
    type: String,
    enum: ['global', 'countries', 'regions']
  },
  countries: {
    type: [{ type: String, trim: true, maxlength: 100 }],
    default: undefined
  },
  regions: {
    type: [{ type: String, trim: true, maxlength: 100 }],
    default: undefined
  }
}, { _id: false });

const jobSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Please add a job title'],
      trim: true,
    },
    company: {
      type: String,
      required: [true, 'Please add a company name'],
      trim: true,
    },
    location: {
      type: String,
      required: [true, 'Please add a location'],
      trim: true,
    },
    country: { type: String, trim: true, maxlength: 100 },
    county: { type: String, trim: true, maxlength: 100 },
    city: { type: String, trim: true, maxlength: 120 },
    settlement: { type: String, trim: true, maxlength: 120 },
    workMode: { type: String, enum: WORK_MODES },
    remoteEligibility: { type: remoteEligibilitySchema },
    employmentType: { type: String, enum: EMPLOYMENT_TYPES },
    experienceLevel: { type: String, enum: EXPERIENCE_LEVELS },
    educationLevel: { type: String, enum: EDUCATION_LEVELS },
    salaryMin: { type: Number, min: 0 },
    salaryMax: { type: Number, min: 0 },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      match: /^[A-Z]{3}$/
    },
    openDate: { type: Date, default: Date.now },
    deadline: { type: Date },
    isFeatured: { type: Boolean, default: false },
    applicationDeadline: { type: Date },
    description: {
      type: String,
      required: [true, 'Please add a job description'],
      trim: true,
    },
    salary: {
      type: String,
      default: 'Competitive',
    },
    jobType: {
      type: String,
      enum: JOB_TYPE_VALUES,
      default: 'Full-time',
    },
    category: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: ['draft', 'pending', 'verified', 'expired', 'closed', 'rejected'],
      default: 'pending',
    },
    publicationStatus: {
      type: String,
      enum: ['draft', 'pending', 'published', 'closed', 'expired', 'rejected'],
    },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'rejected'],
    },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
    },
    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Staff',
    },
    requirements: {
      type: [String],
    },
    skills: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      default: undefined
    },
    applicationMethod: {
      type: String,
      enum: ['internal', 'external']
    },
    sourceName: {
      type: String,
      trim: true,
      maxlength: 160
    },
    externalId: {
      type: String,
      trim: true,
      maxlength: 200
    },
    originalSourceUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      validate: {
        validator(value) {
          return !value || isHttpUrl(value);
        },
        message: 'Original source URL must use HTTP or HTTPS'
      }
    },
    applicationUrl: {
      type: String,
      trim: true,
      maxlength: 2048
    },
    companyWebsite: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: '',
      validate: {
        validator(value) {
          return !value || isHttpUrl(value);
        },
        message: 'Company website must use HTTP or HTTPS'
      }
    },
    companyLinkedin: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: '',
      validate: {
        validator(value) {
          return !value || isHttpUrl(value);
        },
        message: 'Company LinkedIn URL must use HTTP or HTTPS'
      }
    },
    companyInstagram: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: '',
      validate: {
        validator(value) {
          return !value || isHttpUrl(value);
        },
        message: 'Company Instagram URL must use HTTP or HTTPS'
      }
    },
    companyTiktok: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: '',
      validate: {
        validator(value) {
          return !value || isHttpUrl(value);
        },
        message: 'Company TikTok URL must use HTTP or HTTPS'
      }
    },
    applicationInstructions: {
      type: String,
      trim: true,
      maxlength: 1500,
      default: ''
    },
  },
  {
    timestamps: true, // Automatically adds createdAt and updatedAt fields
  }
);

jobSchema.index({ organization: 1, publicationStatus: 1 });
jobSchema.index({
  publicationStatus: 1,
  verificationStatus: 1,
  country: 1,
  county: 1,
  settlement: 1,
  city: 1,
  applicationDeadline: 1
});
jobSchema.index({
  publicationStatus: 1,
  verificationStatus: 1,
  county: 1,
  settlement: 1,
  city: 1,
  applicationDeadline: 1
});
jobSchema.index({
  publicationStatus: 1,
  verificationStatus: 1,
  workMode: 1,
  employmentType: 1,
  createdAt: -1
});
jobSchema.index({
  publicationStatus: 1,
  verificationStatus: 1,
  applicationDeadline: 1,
  createdAt: -1
});
jobSchema.index({ publicationStatus: 1, verificationStatus: 1, createdAt: -1 });
jobSchema.index({ publicationStatus: 1, verificationStatus: 1, salaryMin: -1, createdAt: -1 });
jobSchema.index({ publicationStatus: 1, verificationStatus: 1, category: 1, createdAt: -1 });
jobSchema.index({
  title: 'text',
  company: 'text',
  description: 'text',
  category: 'text',
  skills: 'text',
  requirements: 'text',
  location: 'text',
  country: 'text',
  county: 'text',
  settlement: 'text',
  city: 'text'
}, { name: 'job_discovery_text' });
jobSchema.index(
  { sourceName: 1, externalId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      applicationMethod: 'external',
      externalId: { $type: 'string', $gt: '' }
    }
  }
);

jobSchema.pre('validate', function validateStructuredPosting() {
  if (
    this.salaryMin !== undefined
    && this.salaryMax !== undefined
    && this.salaryMax < this.salaryMin
  ) {
    this.invalidate('salaryMax', 'Maximum salary cannot be lower than minimum salary');
  }

  if (this.applicationMethod === 'external') {
    if (!this.sourceName?.trim()) {
      this.invalidate('sourceName', 'External jobs must identify their source');
    }
    if (!isHttpUrl(this.applicationUrl)) {
      this.invalidate('applicationUrl', 'External jobs must use a valid HTTP or HTTPS application URL');
    }
  }

  if (
    this.workMode === 'remote'
    && this.remoteEligibility?.scope === 'countries'
    && !this.remoteEligibility.countries?.length
  ) {
    this.invalidate('remoteEligibility.countries', 'List at least one eligible country');
  }
  if (
    this.workMode === 'remote'
    && this.remoteEligibility?.scope === 'regions'
    && !this.remoteEligibility.regions?.length
  ) {
    this.invalidate('remoteEligibility.regions', 'List at least one eligible region');
  }
});

module.exports = mongoose.model('Job', jobSchema);
module.exports.WORK_MODES = WORK_MODES;
module.exports.EMPLOYMENT_TYPES = EMPLOYMENT_TYPES;
module.exports.EXPERIENCE_LEVELS = EXPERIENCE_LEVELS;
module.exports.EDUCATION_LEVELS = EDUCATION_LEVELS;