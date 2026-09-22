import { prisma } from '../db/prismaClient.js';

export class CategoryService {
  /**
   * Get all stock categories
   */
  static async getCategories(options = {}, client = prisma) {
    const where = {};
    if (options.activeOnly) {
      where.isActive = true;
    }
    return client.stockCategory.findMany({
      where,
      orderBy: { code: 'asc' },
    });
  }

  /**
   * Derive backend-authoritative next sequential category code (01, 02, 03...)
   */
  static async getNextCategoryCode(client = prisma) {
    const categories = await client.stockCategory.findMany({ select: { code: true } });
    let maxSeq = 0;
    categories.forEach((cat) => {
      const num = parseInt(cat.code, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    });
    return String(maxSeq + 1).padStart(2, '0');
  }

  /**
   * Create a new StockCategory
   */
  static async createCategory(inputData, client = prisma) {
    const { name } = inputData || {};

    if (!name || typeof name !== 'string' || !name.trim()) {
      const err = new Error('Category name is required.');
      err.statusCode = 400;
      throw err;
    }

    const trimmedName = name.trim();

    // Check duplicate name
    const existingName = await client.stockCategory.findFirst({
      where: { name: { equals: trimmedName, mode: 'insensitive' } },
    });
    if (existingName) {
      const err = new Error(`Category name "${trimmedName}" already exists.`);
      err.statusCode = 409;
      throw err;
    }

    const code = await this.getNextCategoryCode(client);

    return client.stockCategory.create({
      data: {
        code,
        name: trimmedName,
        isActive: true,
      },
    });
  }

  /**
   * Update an existing StockCategory
   */
  static async updateCategory(id, inputData, client = prisma) {
    const category = await client.stockCategory.findUnique({ where: { id } });
    if (!category) {
      const err = new Error(`Stock category with ID "${id}" not found.`);
      err.statusCode = 404;
      throw err;
    }

    const updatePayload = {};

    if (inputData.name !== undefined) {
      if (typeof inputData.name !== 'string' || !inputData.name.trim()) {
        const err = new Error('Category name cannot be empty.');
        err.statusCode = 400;
        throw err;
      }
      const trimmedName = inputData.name.trim();
      const duplicate = await client.stockCategory.findFirst({
        where: {
          name: { equals: trimmedName, mode: 'insensitive' },
          NOT: { id },
        },
      });
      if (duplicate) {
        const err = new Error(`Category name "${trimmedName}" already exists.`);
        err.statusCode = 409;
        throw err;
      }
      updatePayload.name = trimmedName;
    }

    if (inputData.isActive !== undefined) {
      updatePayload.isActive = Boolean(inputData.isActive);
    }

    return client.stockCategory.update({
      where: { id },
      data: updatePayload,
    });
  }

  /**
   * Delete a StockCategory (fails if subcategories exist)
   */
  static async deleteCategory(id, client = prisma) {
    const category = await client.stockCategory.findUnique({ where: { id } });
    if (!category) {
      const err = new Error(`Stock category with ID "${id}" not found.`);
      err.statusCode = 404;
      throw err;
    }

    const subCount = await client.stockSubCategory.count({
      where: { categoryId: id },
    });

    if (subCount > 0) {
      const err = new Error(`Cannot delete category "${category.name}" because it has ${subCount} subcategory(ies).`);
      err.statusCode = 409;
      throw err;
    }

    await client.stockCategory.delete({ where: { id } });
    return { deleted: true, category };
  }

  /**
   * Get all stock subcategories
   */
  static async getSubCategories(options = {}, client = prisma) {
    const where = {};
    if (options.categoryId) {
      where.categoryId = options.categoryId;
    }
    if (options.activeOnly) {
      where.isActive = true;
    }
    return client.stockSubCategory.findMany({
      where,
      orderBy: { code: 'asc' },
      include: {
        category: {
          select: { id: true, code: true, name: true, isActive: true },
        },
      },
    });
  }

  /**
   * Derive backend-authoritative next sequential subcategory code (<category code><2-digit seq>)
   */
  static async getNextSubCategoryCode(categoryId, categoryCode, client = prisma) {
    const subCategories = await client.stockSubCategory.findMany({
      where: { categoryId },
      select: { code: true },
    });

    let maxSeq = 0;
    subCategories.forEach((sub) => {
      // Subcategory code is formatted as catCode + 2-digit sequence, e.g. 0101
      if (sub.code.startsWith(categoryCode)) {
        const seqPart = sub.code.slice(categoryCode.length);
        const num = parseInt(seqPart, 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    });

    return `${categoryCode}${String(maxSeq + 1).padStart(2, '0')}`;
  }

  /**
   * Create a new StockSubCategory
   */
  static async createSubCategory(inputData, client = prisma) {
    const { categoryId, name } = inputData || {};

    if (!categoryId || typeof categoryId !== 'string') {
      const err = new Error('Parent category ID is required.');
      err.statusCode = 400;
      throw err;
    }

    if (!name || typeof name !== 'string' || !name.trim()) {
      const err = new Error('Subcategory name is required.');
      err.statusCode = 400;
      throw err;
    }

    const parentCategory = await client.stockCategory.findUnique({ where: { id: categoryId } });
    if (!parentCategory) {
      const err = new Error(`Parent category with ID "${categoryId}" not found.`);
      err.statusCode = 404;
      throw err;
    }

    if (parentCategory.isActive === false) {
      const err = new Error(`Cannot create subcategory under inactive category "${parentCategory.name}".`);
      err.statusCode = 400;
      throw err;
    }

    const trimmedName = name.trim();

    // Check duplicate subcategory name under same parent category
    const existingName = await client.stockSubCategory.findFirst({
      where: {
        categoryId,
        name: { equals: trimmedName, mode: 'insensitive' },
      },
    });
    if (existingName) {
      const err = new Error(`Subcategory name "${trimmedName}" already exists in category "${parentCategory.name}".`);
      err.statusCode = 409;
      throw err;
    }

    const code = await this.getNextSubCategoryCode(categoryId, parentCategory.code, client);

    return client.stockSubCategory.create({
      data: {
        categoryId,
        code,
        name: trimmedName,
        isActive: true,
      },
      include: {
        category: {
          select: { id: true, code: true, name: true, isActive: true },
        },
      },
    });
  }

  /**
   * Update an existing StockSubCategory
   */
  static async updateSubCategory(id, inputData, client = prisma) {
    const subCategory = await client.stockSubCategory.findUnique({ where: { id } });
    if (!subCategory) {
      const err = new Error(`Stock subcategory with ID "${id}" not found.`);
      err.statusCode = 404;
      throw err;
    }

    const updatePayload = {};

    if (inputData.name !== undefined) {
      if (typeof inputData.name !== 'string' || !inputData.name.trim()) {
        const err = new Error('Subcategory name cannot be empty.');
        err.statusCode = 400;
        throw err;
      }
      const trimmedName = inputData.name.trim();
      const duplicate = await client.stockSubCategory.findFirst({
        where: {
          categoryId: subCategory.categoryId,
          name: { equals: trimmedName, mode: 'insensitive' },
          NOT: { id },
        },
      });
      if (duplicate) {
        const err = new Error(`Subcategory name "${trimmedName}" already exists in this category.`);
        err.statusCode = 409;
        throw err;
      }
      updatePayload.name = trimmedName;
    }

    if (inputData.isActive !== undefined) {
      updatePayload.isActive = Boolean(inputData.isActive);
    }

    return client.stockSubCategory.update({
      where: { id },
      data: updatePayload,
      include: {
        category: {
          select: { id: true, code: true, name: true, isActive: true },
        },
      },
    });
  }

  /**
   * Delete a StockSubCategory
   */
  static async deleteSubCategory(id, client = prisma) {
    const subCategory = await client.stockSubCategory.findUnique({ where: { id } });
    if (!subCategory) {
      const err = new Error(`Stock subcategory with ID "${id}" not found.`);
      err.statusCode = 404;
      throw err;
    }

    await client.stockSubCategory.delete({ where: { id } });
    return { deleted: true, subCategory };
  }
}
