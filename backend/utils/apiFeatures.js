const FILTER_OPERATORS = new Set(['gte', 'gt', 'lte', 'lt']);
const RESERVED_QUERY_KEYS = new Set(['page', 'sort', 'limit', 'fields', 'keyword']);
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

class APIFeatures {
  constructor(query, queryString) {
    if (!query || !query.model || !query.model.schema) {
      throw new TypeError('APIFeatures requires a Mongoose query');
    }

    this.query = query;
    this.queryString = queryString || {};
  }

  search() {
    const keyword = this.queryString.keyword;
    if (typeof keyword === 'string' && keyword.trim()) {
      const escapedKeyword = keyword.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escapedKeyword, $options: 'i' };
      this.query.find({
        $or: [
          { title: regex },
          { company: regex },
          { location: regex }
        ]
      });
    }

    return this;
  }

  filter() {
    const filters = {};
    const schema = this.query.model.schema;

    for (const [rawField, value] of Object.entries(this.queryString)) {
      if (RESERVED_QUERY_KEYS.has(rawField)) {
        continue;
      }

      const bracketOperator = rawField.match(/^(.+)\[(gte|gt|lte|lt)\]$/);
      const field = bracketOperator ? bracketOperator[1] : rawField;
      const schemaPath = schema.path(field);
      if (!schemaPath || field.startsWith('$')) {
        throw new TypeError(`Unsupported filter field: ${field}`);
      }

      let fieldFilter;
      if (bracketOperator) {
        fieldFilter = { [`$${bracketOperator[2]}`]: value };
      } else if (value && typeof value === 'object' && !Array.isArray(value)) {
        fieldFilter = {};
        for (const [operator, operatorValue] of Object.entries(value)) {
          if (!FILTER_OPERATORS.has(operator)) {
            throw new TypeError(`Unsupported filter operator: ${operator}`);
          }
          fieldFilter[`$${operator}`] = operatorValue;
        }
      } else if (Array.isArray(value)) {
        fieldFilter = { $in: value };
      } else {
        fieldFilter = value;
      }

      const enumValues = schemaPath.enumValues;
      if (enumValues && enumValues.length > 0) {
        const values = Array.isArray(fieldFilter)
          ? fieldFilter
          : fieldFilter && typeof fieldFilter === 'object'
            ? Object.values(fieldFilter).flat()
            : [fieldFilter];
        if (values.some((enumValue) => !enumValues.includes(String(enumValue)))) {
          throw new TypeError(`Invalid value for filter field: ${field}`);
        }
      }

      filters[field] = fieldFilter;
    }

    this.query.find(filters);
    return this;
  }

  sort() {
    const sortValue = this.queryString.sort;
    const sortFields = typeof sortValue === 'string' && sortValue.trim()
      ? sortValue.split(',').map((field) => field.trim())
      : ['-createdAt'];

    for (const field of sortFields) {
      const path = field.startsWith('-') ? field.slice(1) : field;
      if (!path || !this.query.model.schema.path(path)) {
        throw new TypeError(`Unsupported sort field: ${path}`);
      }
    }

    this.query.sort(sortFields.join(' '));
    return this;
  }

  limitFields() {
    const fields = this.queryString.fields;
    if (typeof fields === 'string' && fields.trim()) {
      const selectedFields = fields.split(',').map((field) => field.trim());
      for (const field of selectedFields) {
        if (!field || !this.query.model.schema.path(field)) {
          throw new TypeError(`Unsupported projection field: ${field}`);
        }
      }
      this.query.select(selectedFields.join(' '));
    }

    return this;
  }

  async paginate() {
    const page = this.parsePositiveInteger(this.queryString.page, DEFAULT_PAGE, 'page');
    const requestedLimit = this.parsePositiveInteger(this.queryString.limit, DEFAULT_LIMIT, 'limit');
    const limit = Math.min(requestedLimit, MAX_LIMIT);
    const filter = this.query.getFilter();
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip)) {
      throw new TypeError('page is too large');
    }

    const [data, totalCount] = await Promise.all([
      this.query.skip(skip).limit(limit).exec(),
      this.query.model.countDocuments(filter).exec()
    ]);

    return {
      data,
      pagination: {
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
        page,
        limit
      }
    };
  }

  parsePositiveInteger(value, defaultValue, field) {
    if (value === undefined) {
      return defaultValue;
    }

    const parsedValue = typeof value === 'string' || typeof value === 'number'
      ? Number(value)
      : Number.NaN;
    if (!Number.isSafeInteger(parsedValue) || parsedValue < 1) {
      throw new TypeError(`${field} must be a positive integer`);
    }

    return parsedValue;
  }
}

module.exports = APIFeatures;
