-- CreateTable
CREATE TABLE "stock_categories" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_subcategories" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_subcategories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_categories_code_key" ON "stock_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "stock_categories_name_key" ON "stock_categories"("name");

-- CreateIndex
CREATE INDEX "stock_categories_code_idx" ON "stock_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "stock_subcategories_code_key" ON "stock_subcategories"("code");

-- CreateIndex
CREATE INDEX "stock_subcategories_categoryId_idx" ON "stock_subcategories"("categoryId");

-- CreateIndex
CREATE INDEX "stock_subcategories_code_idx" ON "stock_subcategories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "stock_subcategories_categoryId_name_key" ON "stock_subcategories"("categoryId", "name");

-- AddForeignKey
ALTER TABLE "stock_subcategories" ADD CONSTRAINT "stock_subcategories_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "stock_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
