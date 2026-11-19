/**
 * E2E Test Specification: Health Probe Verification
 * Designed for Playwright / Cypress execution against the running application.
 */

export const healthE2ETestPlan = {
  name: 'PubliLoc Technical Foundation E2E',
  scenarios: [
    {
      name: 'Verify Health Check API returns 200 and healthy JSON payload',
      endpoint: '/api/health',
      expectedStatus: 200,
      validate: (data: Record<string, unknown>) => {
        return data.success === true && typeof data.data === 'object';
      },
    },
    {
      name: 'Verify Homepage loads and renders Architecture overview',
      url: '/',
      expectedElements: [
        '#main-header',
        '#health-probe-section',
        '#architecture-pillars-section',
        '#tier-structure-section',
      ],
    },
  ],
};
