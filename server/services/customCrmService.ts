import crypto from 'crypto';
import { CustomCrmSettings, CustomCrmFieldMapping } from '@shared/schema';
import { decrypt } from './encryptionService';

function validateUrl(baseUrl: string, endpoint: string): { valid: boolean; error?: string; fullUrl: string } {
  const fullUrl = `${baseUrl}${endpoint}`;
  try {
    const parsed = new URL(fullUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { valid: false, error: 'Only HTTP/HTTPS protocols are allowed', fullUrl };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0' || hostname === '::1' || hostname.endsWith('.local') || hostname.startsWith('10.') || hostname.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) {
      return { valid: false, error: 'Private/internal network addresses are not allowed', fullUrl };
    }
    return { valid: true, fullUrl };
  } catch {
    return { valid: false, error: 'Invalid URL format', fullUrl };
  }
}

export interface DocumentFile {
  url: string;
  fileName?: string;
  mimeType?: string;
}

export interface CustomCrmLeadContext {
  lead: {
    customerName?: string | null;
    customerEmail?: string | null;
    customerPhone?: string | null;
    loanAmount?: string | null;
    address?: string | null;
    loanType?: string | null;
    senderPhone?: string | null;
  };
  extracted?: Record<string, string | null>;
  documents?: Record<string, DocumentFile[]>;
}

export function resolveFieldValue(
  sourceType: string,
  sourceField: string | null,
  customValue: string | null,
  leadContext: CustomCrmLeadContext
): string | undefined {
  if (sourceType === 'custom') {
    return customValue || undefined;
  }

  if (sourceType === 'dynamic' && sourceField) {
    const [category, field] = sourceField.split('.');

    if (category === 'lead') {
      const lead = leadContext.lead;
      switch (field) {
        case 'customerName': return lead.customerName || undefined;
        case 'customerEmail': return lead.customerEmail || undefined;
        case 'customerPhone': return lead.customerPhone || undefined;
        case 'loanAmount': return lead.loanAmount || undefined;
        case 'address': return lead.address || undefined;
        case 'loanType': return lead.loanType || undefined;
        case 'senderPhone': return lead.senderPhone || undefined;
      }
    } else if (category === 'extracted' && leadContext.extracted) {
      const val = leadContext.extracted[field];
      return val || undefined;
    } else if (category === 'document' && leadContext.documents) {
      const parts = sourceField.split('.');
      const docType = parts[1];
      if (!docType) return undefined;
      const modifier = parts[2];
      const docs = leadContext.documents[docType];
      if (!docs || docs.length === 0) return undefined;

      if (modifier === 'all') {
        return docs.map(d => d.url).filter(Boolean).join(',');
      }
      return docs[0]?.url || undefined;
    }
  }

  return undefined;
}

export function buildPayload(
  settings: CustomCrmSettings,
  fieldMappings: CustomCrmFieldMapping[],
  leadContext: CustomCrmLeadContext
): Record<string, string> {
  const payload: Record<string, string> = {};

  const enabledMappings = fieldMappings
    .filter(m => m.isEnabled === 'true')
    .sort((a, b) => a.sortOrder - b.sortOrder);

  for (const mapping of enabledMappings) {
    const value = resolveFieldValue(
      mapping.sourceType,
      mapping.sourceField,
      mapping.customValue,
      leadContext
    );
    if (value !== undefined) {
      payload[mapping.crmField] = value;
    }
  }

  return payload;
}

export function generateChecksumHmac(
  payload: Record<string, string>,
  secretKey: string
): string {
  const sortedKeys = Object.keys(payload).sort();
  const values = sortedKeys.map(k => payload[k]);
  const dataString = values.join('||');

  const hmac = crypto.createHmac('sha256', secretKey);
  hmac.update(dataString);
  return hmac.digest('hex');
}

export async function syncLead(
  settings: CustomCrmSettings,
  fieldMappings: CustomCrmFieldMapping[],
  leadContext: CustomCrmLeadContext
): Promise<{ success: boolean; leadId?: string; message: string; payload?: Record<string, string> }> {
  try {
    const payload = buildPayload(settings, fieldMappings, leadContext);

    if (Object.keys(payload).length === 0) {
      return {
        success: false,
        message: 'No field mappings configured or no data available for sync',
      };
    }

    let decryptedAuthKey: string | undefined;
    if (settings.authKey) {
      try {
        decryptedAuthKey = decrypt(settings.authKey);
      } catch (e) {
        console.error('[CustomCRM] Failed to decrypt authKey:', e);
        return { success: false, message: 'Failed to decrypt authentication key' };
      }
    }

    if (settings.authType === 'checksum_hmac' && decryptedAuthKey) {
      payload['Checksum'] = generateChecksumHmac(payload, decryptedAuthKey);
    }

    const urlValidation = validateUrl(settings.apiBaseUrl || '', settings.apiEndpoint || '');
    if (!urlValidation.valid) {
      return { success: false, message: urlValidation.error || 'Invalid API URL', payload };
    }
    const url = urlValidation.fullUrl;

    const headers: Record<string, string> = {};

    if (settings.authType === 'api_key' && decryptedAuthKey) {
      const headerName = settings.authHeaderName || 'X-Api-Key';
      headers[headerName] = decryptedAuthKey;
    } else if (settings.authType === 'bearer' && decryptedAuthKey) {
      headers['Authorization'] = `Bearer ${decryptedAuthKey}`;
    }

    let response: Response;

    if (settings.contentType === 'json') {
      headers['Content-Type'] = 'application/json';
      response = await fetch(url, {
        method: settings.httpMethod || 'POST',
        headers,
        body: JSON.stringify(payload),
      });
    } else {
      const formData = new FormData();
      for (const [key, value] of Object.entries(payload)) {
        formData.append(key, value);
      }
      response = await fetch(url, {
        method: settings.httpMethod || 'POST',
        headers,
        body: formData,
      });
    }

    const responseText = await response.text();
    console.log(`[CustomCRM] Response status: ${response.status} - Body: ${responseText.slice(0, 500)}`);

    let responseData: any;
    try {
      responseData = JSON.parse(responseText);
    } catch {
      responseData = { raw: responseText };
    }

    if (!response.ok) {
      const errorMsg = responseData?.message || responseData?.error || responseData?.ExceptionMessage || `HTTP ${response.status} ${response.statusText}`;
      return {
        success: false,
        message: `CRM sync failed: ${errorMsg}`,
        payload,
      };
    }

    const leadId = responseData?.id || responseData?.Id || responseData?.leadId || responseData?.lead_id || undefined;

    return {
      success: true,
      leadId: leadId ? String(leadId) : undefined,
      message: `Lead synced successfully to ${settings.name || 'Custom CRM'}`,
      payload,
    };
  } catch (error: any) {
    console.error('[CustomCRM] syncLead error:', error);
    return {
      success: false,
      message: error.message || 'Failed to sync lead to Custom CRM',
    };
  }
}

export async function testConnection(
  settings: CustomCrmSettings
): Promise<{ success: boolean; message: string }> {
  try {
    const urlValidation = validateUrl(settings.apiBaseUrl || '', settings.apiEndpoint || '');
    if (!urlValidation.valid) {
      return { success: false, message: urlValidation.error || 'Invalid API URL' };
    }
    const url = urlValidation.fullUrl;

    let decryptedAuthKey: string | undefined;
    if (settings.authKey) {
      try {
        decryptedAuthKey = decrypt(settings.authKey);
      } catch (e) {
        console.error('[CustomCRM] Failed to decrypt authKey for test:', e);
        return { success: false, message: 'Failed to decrypt authentication key' };
      }
    }

    const headers: Record<string, string> = {};

    if (settings.authType === 'api_key' && decryptedAuthKey) {
      const headerName = settings.authHeaderName || 'X-Api-Key';
      headers[headerName] = decryptedAuthKey;
    } else if (settings.authType === 'bearer' && decryptedAuthKey) {
      headers['Authorization'] = `Bearer ${decryptedAuthKey}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(url, {
        method: 'HEAD',
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (response.ok || response.status === 405 || response.status === 404 || response.status === 401 || response.status === 403) {
        if (response.status === 401 || response.status === 403) {
          return {
            success: false,
            message: `Endpoint reachable but authentication failed (HTTP ${response.status}). Check your credentials.`,
          };
        }
        return {
          success: true,
          message: `Endpoint is reachable (HTTP ${response.status})`,
        };
      }

      return {
        success: false,
        message: `Endpoint returned HTTP ${response.status} ${response.statusText}`,
      };
    } catch (fetchError: any) {
      clearTimeout(timeout);
      if (fetchError.name === 'AbortError') {
        return { success: false, message: 'Connection timed out after 10 seconds' };
      }
      throw fetchError;
    }
  } catch (error: any) {
    console.error('[CustomCRM] testConnection error:', error);
    return {
      success: false,
      message: error.message || 'Failed to connect to CRM endpoint',
    };
  }
}
