import { validateVeracodeCreds } from '../../service/veracodeService'; // Adjust path as needed
import { RestUtil } from '../../utils/RestUtil';
import { calculateAuthorizationHeader } from '../../utils/util';
import { logger } from '../../utils/logging';
import { HttpStatusCode } from 'axios';

jest.mock('../../utils/RestUtil', () => ({
  RestUtil: {
    get: jest.fn()
  }
}));

jest.mock('../../utils/util', () => ({
  calculateAuthorizationHeader: jest.fn()
}));

jest.mock('../../utils/logging', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn()
  }
}));

describe('validateVeracodeCreds', () => {
  const mockVid = 'abc-12345';
  const mockVkey = 'xyz-67890';
  const mockUri = 'api.veracode.com';
  const mockSelfUri = '/self';
  const mockUser = 'testUser';
  const expectedAuthHeader = 'mocked-auth-header';

  beforeEach(() => {
    (calculateAuthorizationHeader as jest.Mock).mockReturnValue(expectedAuthHeader);
  });

  it('should call validateVeracodeCreds with correct parameters and return response on success', async () => {
    const mockResponse = { status: 200, data: { message: 'success' } };
    (RestUtil.get as jest.Mock).mockResolvedValue(mockResponse);

    const result = await validateVeracodeCreds(mockVid, mockVkey, mockUri, mockSelfUri, mockUser);

    expect(logger.info).toHaveBeenCalledWith(`Validating veracode credentials for ${mockUser} user`);
    expect(RestUtil.get).toHaveBeenCalledWith(
      `https://${mockUri}${mockSelfUri}`,
      {
        Authorization: expectedAuthHeader,
        'Content-Type': 'application/json',
      }
    );
    expect(result).toEqual(mockResponse);
  });

  it('should return error response and log error on failure', async () => {
    const mockError = new Error('Request failed');
    (RestUtil.get as jest.Mock).mockRejectedValue(mockError);

    const result = await validateVeracodeCreds(mockVid, mockVkey, mockUri, mockSelfUri, mockUser);

    expect(logger.error).toHaveBeenCalledWith(
      `Error while validating veracode credentials for ${mockUser} user: ${mockError}`
    );
    expect(result).toEqual({
      status: HttpStatusCode.InternalServerError,
      data: null,
      error: `Error while validating veracode credentials: ${mockError}`,
    });
  });

  it('should handle EU URI case by splitting vid and vkey', async () => {
    const mockResponse = { status: 200, data: { data: 'success' } };
    (RestUtil.get as jest.Mock).mockResolvedValue(mockResponse);
    const euVid = 'eu-vidPart';
    const euVkey = 'eu-vkeyPart';
    const resourceUri = 'api.veracode.eu';

    await validateVeracodeCreds(euVid, euVkey, resourceUri, mockSelfUri, mockUser);

    expect(calculateAuthorizationHeader).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'vidPart', key: 'vkeyPart', host: resourceUri })
    );
  });
});
