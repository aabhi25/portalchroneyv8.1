import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import MoreFeaturesNavTabs from "@/components/MoreFeaturesNavTabs";
import { useQuery } from "@tanstack/react-query";
import type { MeResponseDto } from "@shared/dto";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Loader2, CheckCircle2, XCircle, Eye, EyeOff, ArrowLeft, KeyRound, Zap, TableProperties, Globe, Plus, Trash2, Pencil } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";

type Section = 'connection' | 'auth' | 'sync' | 'mappings' | null;

interface FieldMapping {
  id: string;
  crmField: string;
  sourceType: 'dynamic' | 'custom';
  sourceField: string | null;
  customValue: string | null;
  displayName: string;
  isEnabled: string;
  sortOrder: number;
}

interface FieldOption {
  value: string;
  label: string;
}

interface FieldGroup {
  label: string;
  fields: FieldOption[];
}

interface AvailableFieldsResponse {
  groups: FieldGroup[];
}

const sectionTitles: Record<string, string> = {
  connection: 'Connection Settings',
  auth: 'Authentication',
  sync: 'Auto-Sync',
  mappings: 'Field Mappings',
};

export default function CustomCrmSettings() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { data: currentUser } = useQuery<MeResponseDto>({ queryKey: ["/api/auth/me"] });
  const { data: availableFields } = useQuery<AvailableFieldsResponse>({ queryKey: ["/api/custom-crm/available-fields"] });

  const [activeSection, setActiveSection] = useState<Section>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'success' | 'error' | null>(null);
  const [connectionMessage, setConnectionMessage] = useState('');

  const [name, setName] = useState('Custom CRM');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [apiEndpoint, setApiEndpoint] = useState('');
  const [httpMethod, setHttpMethod] = useState('POST');
  const [contentType, setContentType] = useState('form-data');
  const [authType, setAuthType] = useState('none');
  const [authKey, setAuthKey] = useState('');
  const [authHeaderName, setAuthHeaderName] = useState('');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [hasCredentials, setHasCredentials] = useState(false);
  const [showAuthKey, setShowAuthKey] = useState(false);
  const [authKeyChanged, setAuthKeyChanged] = useState(false);

  const [mappings, setMappings] = useState<FieldMapping[]>([]);
  const [mappingDialogOpen, setMappingDialogOpen] = useState(false);
  const [editingMapping, setEditingMapping] = useState<FieldMapping | null>(null);
  const [deleteDialogId, setDeleteDialogId] = useState<string | null>(null);
  const [crmField, setCrmField] = useState('');
  const [sourceType, setSourceType] = useState<'dynamic' | 'custom'>('dynamic');
  const [sourceField, setSourceField] = useState('lead.customerName');
  const [customValue, setCustomValue] = useState('');
  const [displayName, setDisplayName] = useState('');

  useEffect(() => {
    fetchSettings();
  }, []);

  useEffect(() => {
    if (activeSection === 'mappings') loadMappings();
  }, [activeSection]);

  const fetchSettings = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/custom-crm/settings', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setName(data.name || 'Custom CRM');
        setApiBaseUrl(data.apiBaseUrl || '');
        setApiEndpoint(data.apiEndpoint || '');
        setHttpMethod(data.httpMethod || 'POST');
        setContentType(data.contentType || 'form-data');
        setAuthType(data.authType || 'none');
        setAuthHeaderName(data.authHeaderName || '');
        setAutoSyncEnabled(data.autoSyncEnabled || false);
        setEnabled(data.enabled || false);
        setHasCredentials(!!data.hasCredentials);
      }
    } catch (error: any) {
      console.error('Failed to fetch settings:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadMappings = async () => {
    try {
      const res = await fetch('/api/custom-crm/field-mappings', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setMappings(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error('Failed to load mappings:', error);
    }
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const payload: any = {
        name,
        apiBaseUrl,
        apiEndpoint,
        httpMethod,
        contentType,
        authType,
        authHeaderName: authType === 'api_key' ? authHeaderName : null,
        autoSyncEnabled,
        enabled,
      };
      if (authKeyChanged && authKey) {
        payload.authKey = authKey;
      }

      const res = await fetch('/api/custom-crm/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast({ title: 'Settings Saved', description: 'Custom CRM settings have been saved.' });
        setAuthKey('');
        setAuthKeyChanged(false);
        fetchSettings();
      } else {
        toast({ title: 'Error', description: data.error || 'Failed to save settings', variant: 'destructive' });
      }
    } catch (error: any) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setConnectionStatus(null);
    try {
      const payload: any = {
        apiBaseUrl,
        apiEndpoint,
        httpMethod,
        authType,
        authHeaderName,
      };
      if (authKeyChanged && authKey) {
        payload.authKey = authKey;
      }

      const res = await fetch('/api/custom-crm/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setConnectionStatus('success');
        setConnectionMessage(data.message || 'Connection successful!');
      } else {
        setConnectionStatus('error');
        setConnectionMessage(data.error || 'Connection failed');
      }
    } catch {
      setConnectionStatus('error');
      setConnectionMessage('Network error');
    } finally {
      setTesting(false);
    }
  };

  const handleToggleAutoSync = async (val: boolean) => {
    setAutoSyncEnabled(val);
    try {
      await fetch('/api/custom-crm/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name, apiBaseUrl, apiEndpoint, httpMethod, contentType, authType, authHeaderName, enabled, autoSyncEnabled: val,
        }),
      });
      toast({ title: val ? 'Auto-sync enabled' : 'Auto-sync disabled' });
    } catch {
      toast({ title: 'Error', description: 'Failed to update auto-sync', variant: 'destructive' });
    }
  };

  const openAddMapping = () => {
    setEditingMapping(null);
    setCrmField('');
    setSourceType('dynamic');
    setSourceField('lead.customerName');
    setCustomValue('');
    setDisplayName('');
    setMappingDialogOpen(true);
  };

  const openEditMapping = (m: FieldMapping) => {
    setEditingMapping(m);
    setCrmField(m.crmField);
    setSourceType(m.sourceType);
    setSourceField(m.sourceField || 'lead.customerName');
    setCustomValue(m.customValue || '');
    setDisplayName(m.displayName);
    setMappingDialogOpen(true);
  };

  const handleSaveMapping = async () => {
    if (!crmField || !displayName) {
      toast({ title: 'Missing Fields', description: 'CRM field name and display name are required', variant: 'destructive' });
      return;
    }
    if (sourceType === 'dynamic' && !sourceField) {
      toast({ title: 'Missing Source', description: 'Please select a data source for dynamic mapping', variant: 'destructive' });
      return;
    }
    if (sourceType === 'custom' && !customValue) {
      toast({ title: 'Missing Value', description: 'Please enter a custom value', variant: 'destructive' });
      return;
    }

    const body = {
      crmField,
      sourceType,
      sourceField: sourceType === 'dynamic' ? sourceField : null,
      customValue: sourceType === 'custom' ? customValue : null,
      displayName,
    };

    try {
      if (editingMapping) {
        await fetch(`/api/custom-crm/field-mappings/${editingMapping.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(body),
        });
      } else {
        await fetch('/api/custom-crm/field-mappings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(body),
        });
      }
      setMappingDialogOpen(false);
      loadMappings();
      toast({ title: editingMapping ? 'Mapping updated' : 'Mapping added' });
    } catch (error: any) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    }
  };

  const handleDeleteMapping = async (id: string) => {
    await fetch(`/api/custom-crm/field-mappings/${id}`, { method: 'DELETE', credentials: 'include' });
    setDeleteDialogId(null);
    loadMappings();
    toast({ title: 'Mapping deleted' });
  };

  const handleToggleMapping = async (m: FieldMapping) => {
    const newEnabled = m.isEnabled === 'true' ? 'false' : 'true';
    await fetch(`/api/custom-crm/field-mappings/${m.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ isEnabled: newEnabled }),
    });
    loadMappings();
  };

  if (loading) {
    return (
      <div>
        <MoreFeaturesNavTabs />
        <div className="flex items-center justify-center min-h-screen">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  const activeMappingsCount = mappings.filter(m => m.isEnabled === 'true').length;

  return (
    <div>
      <MoreFeaturesNavTabs />
      <div className="container mx-auto p-6 max-w-4xl">
      <div className="mb-6">
        {activeSection ? (
          <div>
            <Button variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground hover:text-foreground" onClick={() => setActiveSection(null)}>
              <ArrowLeft className="h-4 w-4 mr-1" />
              Back to Dashboard
            </Button>
            <h1 className="text-3xl font-bold mb-2">{sectionTitles[activeSection]}</h1>
            <p className="text-muted-foreground">{name} Integration</p>
          </div>
        ) : (
          <>
            <Button variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground hover:text-foreground" onClick={() => history.back()}>
              <ArrowLeft className="h-4 w-4 mr-1" />
              Back
            </Button>
            <h1 className="text-3xl font-bold mb-2">{name} Integration</h1>
            <p className="text-muted-foreground">
              Connect to any in-house CRM with configurable API endpoints, authentication, and field mappings
            </p>
          </>
        )}
      </div>

      {!activeSection && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="cursor-pointer transition-all hover:shadow-lg hover:border-blue-300 hover:-translate-y-0.5" onClick={() => setActiveSection('connection')}>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-blue-100 dark:bg-blue-900 p-2.5"><Globe className="h-5 w-5 text-blue-600 dark:text-blue-400" /></div>
                <div>
                  <CardTitle className="text-lg">Connection Settings</CardTitle>
                  <CardDescription>Configure API endpoint, HTTP method, and content type</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {apiBaseUrl
                ? <Badge variant="outline" className="text-green-600 border-green-200 bg-green-50 dark:bg-green-950"><CheckCircle2 className="h-3 w-3 mr-1" />Configured</Badge>
                : <Badge variant="outline" className="text-yellow-600 border-yellow-200 bg-yellow-50 dark:bg-yellow-950">Not configured</Badge>}
            </CardContent>
          </Card>

          <Card className="cursor-pointer transition-all hover:shadow-lg hover:border-amber-300 hover:-translate-y-0.5" onClick={() => setActiveSection('auth')}>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-amber-100 dark:bg-amber-900 p-2.5"><KeyRound className="h-5 w-5 text-amber-600 dark:text-amber-400" /></div>
                <div>
                  <CardTitle className="text-lg">Authentication</CardTitle>
                  <CardDescription>API key, bearer token, or checksum (HMAC) auth</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {authType !== 'none'
                ? <Badge variant="outline" className="text-green-600 border-green-200 bg-green-50 dark:bg-green-950"><CheckCircle2 className="h-3 w-3 mr-1" />{authType === 'api_key' ? 'API Key' : authType === 'bearer' ? 'Bearer Token' : 'Checksum HMAC'}</Badge>
                : <Badge variant="outline" className="text-gray-500 border-gray-200 bg-gray-50 dark:bg-gray-900">None</Badge>}
            </CardContent>
          </Card>

          <Card className="cursor-pointer transition-all hover:shadow-lg hover:border-purple-300 hover:-translate-y-0.5" onClick={() => setActiveSection('sync')}>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-purple-100 dark:bg-purple-900 p-2.5"><Zap className="h-5 w-5 text-purple-600 dark:text-purple-400" /></div>
                <div>
                  <CardTitle className="text-lg">Auto-Sync</CardTitle>
                  <CardDescription>Auto-push leads on WhatsApp flow completion</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {autoSyncEnabled
                ? <Badge variant="outline" className="text-green-600 border-green-200 bg-green-50 dark:bg-green-950"><CheckCircle2 className="h-3 w-3 mr-1" />Enabled</Badge>
                : <Badge variant="outline" className="text-gray-500 border-gray-200 bg-gray-50 dark:bg-gray-900">Disabled</Badge>}
            </CardContent>
          </Card>

          <Card className="cursor-pointer transition-all hover:shadow-lg hover:border-orange-300 hover:-translate-y-0.5" onClick={() => setActiveSection('mappings')}>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-orange-100 dark:bg-orange-900 p-2.5"><TableProperties className="h-5 w-5 text-orange-600 dark:text-orange-400" /></div>
                <div>
                  <CardTitle className="text-lg">Field Mappings</CardTitle>
                  <CardDescription>Map WhatsApp lead fields to your CRM fields</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <Badge variant="outline" className="text-orange-600 border-orange-200 bg-orange-50 dark:bg-orange-950">
                {activeMappingsCount > 0 ? `${activeMappingsCount} active mapping${activeMappingsCount !== 1 ? 's' : ''}` : 'No mappings'}
              </Badge>
            </CardContent>
          </Card>
        </div>
      )}

      {activeSection === 'connection' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>API Connection</CardTitle>
              <CardDescription>Configure the CRM API endpoint details</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>CRM Name</Label>
                <Input placeholder="e.g. Caprion, Internal CRM" value={name} onChange={e => setName(e.target.value)} />
                <p className="text-xs text-muted-foreground">A display name to identify this CRM integration</p>
              </div>

              <div className="space-y-2">
                <Label>API Base URL</Label>
                <Input placeholder="e.g. https://api.caprion.in" value={apiBaseUrl} onChange={e => setApiBaseUrl(e.target.value)} />
              </div>

              <div className="space-y-2">
                <Label>API Endpoint Path</Label>
                <Input placeholder="e.g. /api/apiintegration/v4/CreateLead" value={apiEndpoint} onChange={e => setApiEndpoint(e.target.value)} />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>HTTP Method</Label>
                  <Select value={httpMethod} onValueChange={setHttpMethod}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="POST">POST</SelectItem>
                      <SelectItem value="PUT">PUT</SelectItem>
                      <SelectItem value="GET">GET</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Content Type</Label>
                  <Select value={contentType} onValueChange={setContentType}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="form-data">Form Data (multipart)</SelectItem>
                      <SelectItem value="json">JSON (application/json)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                <div>
                  <p className="font-medium">Enable Integration</p>
                  <p className="text-sm text-muted-foreground">Turn on to activate this CRM integration</p>
                </div>
                <Switch checked={enabled} onCheckedChange={setEnabled} />
              </div>

              {connectionStatus && (
                <Alert variant={connectionStatus === 'success' ? 'default' : 'destructive'} className={connectionStatus === 'success' ? 'border-green-200 bg-green-50 dark:bg-green-950' : ''}>
                  <AlertDescription className="flex items-center gap-2">
                    {connectionStatus === 'success' ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <XCircle className="h-4 w-4" />}
                    {connectionMessage}
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex gap-3 pt-2">
                <Button variant="outline" onClick={handleTestConnection} disabled={testing || !apiBaseUrl}>
                  {testing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  Test Connection
                </Button>
                <Button onClick={handleSaveSettings} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  Save Settings
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeSection === 'auth' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Authentication Settings</CardTitle>
              <CardDescription>Configure how requests are authenticated with your CRM API</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Authentication Type</Label>
                <Select value={authType} onValueChange={setAuthType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="api_key">API Key (Custom Header)</SelectItem>
                    <SelectItem value="bearer">Bearer Token</SelectItem>
                    <SelectItem value="checksum_hmac">Checksum HMAC-SHA256</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {authType === 'none' && 'No authentication headers will be sent'}
                  {authType === 'api_key' && 'Send an API key in a custom header (e.g. X-Api-Key)'}
                  {authType === 'bearer' && 'Send a Bearer token in the Authorization header'}
                  {authType === 'checksum_hmac' && 'Generate HMAC-SHA256 checksum from payload (Caprion-style: ksort keys, join values with ||)'}
                </p>
              </div>

              {authType !== 'none' && (
                <>
                  {authType === 'api_key' && (
                    <div className="space-y-2">
                      <Label>Header Name</Label>
                      <Input placeholder="e.g. X-Api-Key" value={authHeaderName} onChange={e => setAuthHeaderName(e.target.value)} />
                      <p className="text-xs text-muted-foreground">The HTTP header name to send the API key in</p>
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label>{authType === 'api_key' ? 'API Key' : authType === 'bearer' ? 'Bearer Token' : 'HMAC Secret Key'}</Label>
                    <div className="relative">
                      <Input
                        type={showAuthKey ? 'text' : 'password'}
                        placeholder={hasCredentials ? '••••••••••••••• (saved)' : `Enter ${authType === 'api_key' ? 'API key' : authType === 'bearer' ? 'bearer token' : 'HMAC secret key'}`}
                        value={authKey}
                        onChange={e => { setAuthKey(e.target.value); setAuthKeyChanged(true); }}
                        className="pr-10"
                      />
                      <Button type="button" variant="ghost" size="sm" className="absolute right-1 top-1 h-7 w-7 p-0" onClick={() => setShowAuthKey(!showAuthKey)}>
                        {showAuthKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                    </div>
                    {hasCredentials && !authKey && <p className="text-xs text-muted-foreground">Leave blank to keep the saved key.</p>}
                  </div>
                </>
              )}

              <div className="flex gap-3 pt-2">
                <Button onClick={handleSaveSettings} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  Save Settings
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeSection === 'sync' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Auto-Sync to {name}</CardTitle>
              <CardDescription>When enabled, leads from WhatsApp flows are automatically pushed to your CRM upon completion.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                <div>
                  <p className="font-medium">Automatic Lead Sync</p>
                  <p className="text-sm text-muted-foreground">Push leads to {name} when WhatsApp flows are completed</p>
                </div>
                <Switch checked={autoSyncEnabled} onCheckedChange={handleToggleAutoSync} />
              </div>
              {!apiBaseUrl && (
                <Alert><AlertDescription>Configure your API connection in Connection Settings before enabling auto-sync.</AlertDescription></Alert>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeSection === 'mappings' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{mappings.length} field{mappings.length !== 1 ? 's' : ''} configured</p>
            <Button size="sm" onClick={openAddMapping}><Plus className="h-4 w-4 mr-1" />Add Mapping</Button>
          </div>

          {mappings.length === 0 ? (
            <Card><CardContent className="py-8 text-center text-muted-foreground">No field mappings configured. Add mappings to define how lead data maps to your CRM fields.</CardContent></Card>
          ) : (
            <div className="space-y-2">
              {mappings.map(m => (
                <Card key={m.id} className={m.isEnabled !== 'true' ? 'opacity-60' : ''}>
                  <CardContent className="py-3 flex items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-medium truncate">{m.crmField}</span>
                        {m.isEnabled !== 'true' && <Badge variant="outline" className="text-xs shrink-0">Disabled</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        {m.displayName} — {m.sourceType === 'custom' ? `"${m.customValue}"` : m.sourceField}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Switch checked={m.isEnabled === 'true'} onCheckedChange={() => handleToggleMapping(m)} />
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditMapping(m)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setDeleteDialogId(m.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <Dialog open={mappingDialogOpen} onOpenChange={setMappingDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingMapping ? 'Edit Field Mapping' : 'Add Field Mapping'}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>CRM Field Name</Label>
              <Input placeholder="e.g. name, mobile, sid" value={crmField} onChange={e => setCrmField(e.target.value)} />
              <p className="text-xs text-muted-foreground">The field name your CRM API expects</p>
            </div>
            <div className="space-y-2">
              <Label>Display Name</Label>
              <Input placeholder="Friendly name for this mapping" value={displayName} onChange={e => setDisplayName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Source Type</Label>
              <Select value={sourceType} onValueChange={(v) => setSourceType(v as 'dynamic' | 'custom')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="dynamic">Dynamic — from lead data</SelectItem>
                  <SelectItem value="custom">Custom — static value</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {sourceType === 'dynamic' ? (
              <div className="space-y-2">
                <Label>Source Field</Label>
                <Select value={sourceField} onValueChange={setSourceField}>
                  <SelectTrigger><SelectValue placeholder={!availableFields ? "Loading fields..." : "Select a field"} /></SelectTrigger>
                  <SelectContent>
                    {availableFields?.groups.map(group => (
                      group.fields.length > 0 ? (
                        <SelectGroup key={group.label}>
                          <SelectLabel className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{group.label}</SelectLabel>
                          {group.fields.map(f => (
                            <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                          ))}
                        </SelectGroup>
                      ) : null
                    ))}
                    {availableFields && availableFields.groups.every(g => g.fields.length === 0) && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">No fields configured. Set up lead fields in WhatsApp settings first.</div>
                    )}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Static Value</Label>
                <Input placeholder="e.g. dealer SID, scheme ID" value={customValue} onChange={e => setCustomValue(e.target.value)} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMappingDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveMapping}>{editingMapping ? 'Update' : 'Add'} Mapping</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteDialogId} onOpenChange={() => setDeleteDialogId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Field Mapping</AlertDialogTitle>
            <AlertDialogDescription>Are you sure you want to delete this field mapping? This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteDialogId && handleDeleteMapping(deleteDialogId)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
    </div>
  );
}
