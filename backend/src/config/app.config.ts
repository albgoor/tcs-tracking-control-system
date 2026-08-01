import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  apiPrefix: process.env.API_PREFIX || 'api/v1',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || 'access-secret',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'refresh-secret',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  permitExpiryDays: parseInt(process.env.PERMIT_EXPIRY_DAYS || '7', 10),
  permitSigningSecret:
    process.env.PERMIT_SIGNING_SECRET ||
    process.env.JWT_ACCESS_SECRET ||
    'permit-signing-secret',
  documentSigningSecret:
    process.env.DOCUMENT_SIGNING_SECRET ||
    process.env.PERMIT_SIGNING_SECRET ||
    process.env.JWT_ACCESS_SECRET ||
    'document-signing-secret',
  allocationCompanyRatio: parseInt(
    process.env.ALLOCATION_COMPANY_RATIO || '70',
    10,
  ),
  allocationIndividualRatio: parseInt(
    process.env.ALLOCATION_INDIVIDUAL_RATIO || '30',
    10,
  ),
  queueOfferTtlMinutes: parseInt(
    process.env.QUEUE_OFFER_TTL_MINUTES || '30',
    10,
  ),
  individualFillDeadlineHours: parseInt(
    process.env.INDIVIDUAL_FILL_DEADLINE_HOURS || '24',
    10,
  ),
  uploadDir: process.env.UPLOAD_DIR || './uploads',
}));
