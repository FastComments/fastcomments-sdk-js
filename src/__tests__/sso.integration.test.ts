import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  createFastCommentsSDK,
  FastCommentsSSO,
  SecureSSOUserData,
  SimpleSSOUserData,
  PublicApi,
  DefaultApi,
  Configuration
} from '../server';
import { ResponseError } from '../generated/src/runtime';
import { API_KEY, TENANT_ID, BASE_URL } from './env';

function hasErrorStatus(expectedStatus?: number) {
  return (error: unknown) => {
    assert.ok(error instanceof ResponseError, `Expected a ResponseError, got: ${error}`);
    if (expectedStatus !== undefined) {
      assert.strictEqual(error.response.status, expectedStatus);
    }
    assert.ok(error.response.status >= 400, `Expected error status >= 400, got: ${error.response.status}`);
    return true;
  };
}

// Test against the real FastComments API
describe('FastComments SSO Integration Tests', () => {

  let sdk: ReturnType<typeof createFastCommentsSDK>;
  let publicApi: PublicApi;
  let defaultApi: DefaultApi;

  beforeEach(() => {
    sdk = createFastCommentsSDK({
      apiKey: API_KEY,
      basePath: BASE_URL
    });

    publicApi = new PublicApi(new Configuration({ basePath: BASE_URL }));
    defaultApi = new DefaultApi(new Configuration({
      apiKey: API_KEY,
      basePath: BASE_URL
    }));
  });

  const mockSecureUser: SecureSSOUserData = {
    id: `test-user-${Date.now()}`,
    email: `test-${Date.now()}@example.com`,
    username: `testuser${Date.now()}`,
    displayName: 'Test User',
    avatar: 'https://example.com/avatar.jpg',
    optedInNotifications: true,
    displayLabel: 'SDK Test User',
    websiteUrl: 'https://example.com',
    isAdmin: false,
    isModerator: false,
    isProfileActivityPrivate: true
  };

  const mockSimpleUser: SimpleSSOUserData = {
    id: `simple-user-${Date.now()}`,
    email: `simple-${Date.now()}@example.com`,
    username: `simpleuser${Date.now()}`,
    displayName: 'Simple Test User',
    avatar: 'https://example.com/simple-avatar.jpg',
    optedInNotifications: false,
    displayLabel: 'Simple SDK Test User'
  };

  describe('Secure SSO API Integration', () => {
    it('should work with PublicApi.getCommentsPublic using secure SSO', async () => {
      const sso = FastCommentsSSO.createSecure(API_KEY, mockSecureUser);

      const response = await publicApi.getCommentsPublic({
        tenantId: TENANT_ID,
        urlId: 'sdk-test-page-secure',
        sso: JSON.stringify(sso.prepareToSend())
      });

      assert.ok(response.comments !== undefined);
      // A token the server does not recognize yields an anonymous user with no username.
      assert.strictEqual(response.user?.username, mockSecureUser.username);
    });

    it('should work with DefaultApi.getComments', async () => {
      const response = await defaultApi.getComments({
        tenantId: TENANT_ID,
        urlId: 'sdk-test-page-secure-admin'
      });

      assert.ok(response.comments !== undefined);
    });

    it('should create comment with secure SSO', async () => {
      const sso = FastCommentsSSO.createSecure(API_KEY, mockSecureUser);

      const response = await publicApi.createCommentPublic({
        tenantId: TENANT_ID,
        urlId: 'sdk-test-page-secure-comment',
        broadcastId: `test-${Date.now()}`,
        commentData: {
          comment: 'Test comment with secure SSO from Node.js SDK',
          date: Date.now(),
          commenterName: mockSecureUser.username,
          url: 'https://example.com/test-page',
          urlId: 'sdk-test-page-secure-comment'
        },
        sso: JSON.stringify(sso.prepareToSend())
      });

      assert.ok(response.comment.commentHTML.includes('Test comment with secure SSO'));
      assert.strictEqual(response.user?.username, mockSecureUser.username);
    });
  });

  describe('Simple SSO API Integration', () => {
    it('should work with PublicApi.getCommentsPublic using simple SSO', async () => {
      const sso = FastCommentsSSO.createSimple(mockSimpleUser);

      const response = await publicApi.getCommentsPublic({
        tenantId: TENANT_ID,
        urlId: 'sdk-test-page-simple',
        sso: sso.createToken()
      });

      assert.ok(response.comments !== undefined);
      assert.strictEqual(response.user?.username, mockSimpleUser.username);
    });

    it('should create comment with simple SSO', async () => {
      const sso = FastCommentsSSO.createSimple(mockSimpleUser, { loginURL: '/login', logoutURL: '/logout' });

      const response = await publicApi.createCommentPublic({
        tenantId: TENANT_ID,
        urlId: 'sdk-test-page-simple-comment',
        broadcastId: `simple-test-${Date.now()}`,
        commentData: {
          comment: 'Test comment with simple SSO from Node.js SDK',
          date: Date.now(),
          commenterName: mockSimpleUser.username,
          url: 'https://example.com/test-page',
          urlId: 'sdk-test-page-simple-comment'
        },
        sso: sso.createToken()
      });

      assert.ok(response.comment.commentHTML.includes('Test comment with simple SSO'));
      assert.strictEqual(response.user?.username, mockSimpleUser.username);
    });
  });

  describe('SDK Integration', () => {
    it('should authenticate with DefaultApi using API key', async () => {
      const response = await sdk.defaultApi.getComments({
        tenantId: TENANT_ID,
        urlId: 'test-page'
      });

      assert.ok(response.comments !== undefined);
    });
  });

  describe('Error Handling', () => {
    it('should reject an invalid tenant ID', async () => {
      const sso = FastCommentsSSO.createSecure(API_KEY, mockSecureUser);

      await assert.rejects(publicApi.getCommentsPublic({
        tenantId: 'invalid-tenant-id',
        urlId: 'test-page',
        sso: JSON.stringify(sso.prepareToSend())
      }), hasErrorStatus());
    });

    it('should reject malformed SSO data', async () => {
      await assert.rejects(publicApi.getCommentsPublic({
        tenantId: TENANT_ID,
        urlId: 'test-page',
        sso: 'invalid-sso-data'
      }), hasErrorStatus());
    });

    it('should reject a token signed with the wrong key', async () => {
      const sso = FastCommentsSSO.createSecure('not-the-api-key', mockSecureUser);

      await assert.rejects(publicApi.getCommentsPublic({
        tenantId: TENANT_ID,
        urlId: 'sdk-test-page-secure',
        sso: JSON.stringify(sso.prepareToSend())
      }), hasErrorStatus(401));
    });
  });

  // Real records often lack optional fields.
  describe('List responses', () => {
    it('should type ids and dates the way the API returns them', async () => {
      const { users } = await defaultApi.getSSOUsers({ tenantId: TENANT_ID });
      assert.ok(users.length > 0);
      assert.ok(users.every(user => user.id));

      const { userBadgeProgresses } = await defaultApi.getUserBadgeProgressList({ tenantId: TENANT_ID });
      assert.ok(userBadgeProgresses.length > 0);
      assert.ok(userBadgeProgresses.every(progress => progress.id));
      for (const { firstCommentDate } of userBadgeProgresses) {
        assert.ok(firstCommentDate == null || typeof firstCommentDate === 'number');
      }

      const { tenantUsers } = await defaultApi.getTenantUsers({ tenantId: TENANT_ID });
      assert.ok(tenantUsers.every(user => user.id));
      const { tenantPackages } = await defaultApi.getTenantPackages({ tenantId: TENANT_ID });
      assert.ok(tenantPackages.every(tenantPackage => tenantPackage.id));
      const { notifications } = await defaultApi.getNotifications({ tenantId: TENANT_ID });
      assert.ok(notifications.every(notification => notification.id));
    });
  });
});
