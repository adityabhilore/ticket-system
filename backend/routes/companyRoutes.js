const express = require('express');
const router = express.Router();

const {
  getCompanyDetails,
  getCompanyDetailsById,
  getAllCompaniesData,
  createNewCompany,
  updateCompanyDetails,
} = require('../controllers/companyController');
const { deleteCompany } = require('../controllers/adminController');

const { verifyToken, authorize, companyFilter } = require('../middleware/authMiddleware');

// All company routes require authentication
router.use(verifyToken, companyFilter);

/**
 * GET /api/companies/me
 * Get current company details
 */
router.get(
  '/me',
  authorize(['Client', 'Engineer', 'Manager']),
  getCompanyDetails
);

/**
 * GET /api/companies
 * Get all companies (Admin or Manager only)
 */
router.get('/', authorize(['Manager', 'Admin']), getAllCompaniesData);

/**
 * POST /api/companies
 * Create new company (Admin or Manager)
 */
router.post('/', authorize(['Manager', 'Admin']), createNewCompany);

/**
 * PUT /api/companies/:companyId
 * Update company (Admin or Manager)
 */
router.put('/:companyId', authorize(['Manager', 'Admin']), updateCompanyDetails);

/**
 * GET /api/companies/:companyId
 * Get specific company details (Admin only)
 */
router.get('/:companyId', authorize(['Manager', 'Admin']), getCompanyDetailsById);

/**
 * DELETE /api/companies/:companyId
 * Delete company and its users (Admin only), same as DELETE /api/admin/companies/:companyId
 */
router.delete('/:companyId', authorize(['Admin']), deleteCompany);

module.exports = router;
