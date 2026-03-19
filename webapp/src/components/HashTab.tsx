import React, { useState, useMemo } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Alert,
  Paper,
  CircularProgress,
  FormControl,
  FormControlLabel,
  InputLabel,
  Select,
  MenuItem,
  Checkbox,
  Switch,
  Tooltip
} from '@mui/material';
import Grid from '@mui/material/Grid';
import { api } from '../api';
import type { Repozitar } from '../types';
import { useAuth } from '../AuthContext';

export const HashTab: React.FC = () => {
  const { user } = useAuth();

  // Step 1: path search
  const [cesta, setCesta] = useState('');
  const [repositories, setRepositories] = useState<Repozitar[]>([]);
  const [fetchLoading, setFetchLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');

  // Step 2: client-side filters
  const [filterProject, setFilterProject] = useState('');
  const [filterVersion, setFilterVersion] = useState('');
  const [filterDevice, setFilterDevice] = useState('');

  // Step 3: selection
  const [selectedRepos, setSelectedRepos] = useState<Set<number>>(new Set()); // keyed by id

  // Step 4: hash update
  const [hash, setHash] = useState('');
  const [autoCommit, setAutoCommit] = useState(true);
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [warningMessage, setWarningMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [showCommitPush, setShowCommitPush] = useState(false);
  const [commitPushLoading, setCommitPushLoading] = useState(false);
  const [commitPushMessage, setCommitPushMessage] = useState('');
  const [commitPushError, setCommitPushError] = useState('');

  const handleFetch = async () => {
    if (!cesta.trim()) return;
    try {
      setFetchLoading(true);
      setFetchError('');
      setFilterProject('');
      setFilterVersion('');
      setFilterDevice('');
      setSelectedRepos(new Set());
      setSuccessMessage('');
      setWarningMessage('');
      setErrorMessage('');
      const response = await api.getRepositoriesByPath(cesta.trim());
      setRepositories(response.data);
      // Pre-check all
      setSelectedRepos(new Set(response.data.map((r: Repozitar) => r.id as number)));
    } catch (e) {
      setFetchError('Error fetching repositories');
      console.error('Error:', e);
    } finally {
      setFetchLoading(false);
    }
  };

  // Unique filter options derived from fetched repos
  const projectOptions = useMemo(() =>
    [...new Set(repositories.map(r => r.projektNazev).filter(Boolean))] as string[],
    [repositories]);

  const versionOptions = useMemo(() =>
    [...new Set(
      repositories
        .filter(r => !filterProject || r.projektNazev === filterProject)
        .map(r => r.vetevVerze)
        .filter(Boolean)
    )] as string[],
    [repositories, filterProject]);

  const deviceOptions = useMemo(() =>
    [...new Set(
      repositories
        .filter(r => !filterProject || r.projektNazev === filterProject)
        .filter(r => !filterVersion || r.vetevVerze === filterVersion)
        .map(r => r.zarizeniNazev)
        .filter(Boolean)
    )] as string[],
    [repositories, filterProject, filterVersion]);

  // Filtered view (client-side)
  const filteredRepos = useMemo(() =>
    repositories.filter(r =>
      (!filterProject || r.projektNazev === filterProject) &&
      (!filterVersion || r.vetevVerze === filterVersion) &&
      (!filterDevice || r.zarizeniNazev === filterDevice)
    ),
    [repositories, filterProject, filterVersion, filterDevice]);

  const handleProjectFilterChange = (val: string) => {
    setFilterProject(val);
    setFilterVersion('');
    setFilterDevice('');
  };

  const handleVersionFilterChange = (val: string) => {
    setFilterVersion(val);
    setFilterDevice('');
  };

  // Checkbox logic based on filtered view
  const allFilteredChecked = filteredRepos.length > 0 && filteredRepos.every(r => selectedRepos.has(r.id as number));
  const someFilteredChecked = filteredRepos.some(r => selectedRepos.has(r.id as number));

  const handleToggleAll = () => {
    const next = new Set(selectedRepos);
    if (allFilteredChecked) {
      filteredRepos.forEach(r => next.delete(r.id as number));
    } else {
      filteredRepos.forEach(r => next.add(r.id as number));
    }
    setSelectedRepos(next);
  };

  const handleToggleRepo = (id: number) => {
    const next = new Set(selectedRepos);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedRepos(next);
  };

  const totalSelected = repositories.filter(r => selectedRepos.has(r.id as number)).length;

  const handleHashChange = async () => {
    const ids = repositories
      .filter(r => selectedRepos.has(r.id as number))
      .map(r => r.id as number);
    if (ids.length === 0 || !hash.trim()) return;

    try {
      setLoading(true);
      setSuccessMessage('');
      setWarningMessage('');
      setErrorMessage('');
      setShowCommitPush(false);
      setCommitPushMessage('');
      setCommitPushError('');

      const response = await api.updateHashMulti(hash.trim(), ids, user?.email, autoCommit);
      const { results } = response.data;

      const failed = results.filter((r: any) => !r.success);
      const succeeded = results.filter((r: any) => r.success);
      const allErrors = succeeded.flatMap((r: any) => r.details?.errors || []);
      const xmlCount = succeeded.reduce((s: number, r: any) => s + (r.details?.xmlUpdates?.length || 0), 0);
      const gitCount = succeeded.reduce((s: number, r: any) =>
        s + (r.details?.gitOperations?.filter((op: any) => op.success)?.length || 0), 0);

      if (failed.length > 0) {
        setWarningMessage(
          `${succeeded.length} updated, ${failed.length} failed:\n` +
          failed.map((r: any) => `• ${r.cesta || r.id}: ${r.error}`).join('\n')
        );
      } else if (allErrors.length > 0) {
        setWarningMessage(
          `Hash updated in database, but some sync operations failed:\n` +
          allErrors.map((e: any) => `• ${e.stage}: ${e.message}`).join('\n') + '\n\n' +
          `✓ ${succeeded.length} repositories updated\n` +
          `✓ ${xmlCount} XML files updated\n` +
          (autoCommit ? `✓ ${gitCount} git commits pushed` : '⏸ Git commit/push skipped (auto-commit off)')
        );
      } else {
        setSuccessMessage(
          `Hash updated successfully!\n\n` +
          `✓ ${succeeded.length} repositories updated\n` +
          `✓ ${xmlCount} XML files updated\n` +
          (autoCommit ? `✓ ${gitCount} git commits pushed` : '⏸ Git commit/push skipped (auto-commit off)')
        );
      }

      if (!autoCommit) {
        setShowCommitPush(true);
      }

      setHash('');
      // Refresh list
      const refreshed = await api.getRepositoriesByPath(cesta.trim());
      setRepositories(refreshed.data);
    } catch (e: any) {
      setErrorMessage('Error updating hash: ' + (e.response?.data?.error || e.message));
      console.error('Error:', e);
    } finally {
      setLoading(false);
    }
  };

  const hasFilters = repositories.length > 0 && (projectOptions.length > 1 || versionOptions.length > 1 || deviceOptions.length > 1);

  return (
    <Box sx={{ p: 3, width: '100%', minHeight: 'calc(100vh - 200px)' }}>
      <Typography variant="h5" gutterBottom>
        Hash Management
      </Typography>

      <Grid container spacing={3} sx={{ width: '100%' }}>
        {/* Search + filters */}
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Repository</Typography>
              <TextField
                fullWidth
                label="Enter path"
                value={cesta}
                onChange={e => setCesta(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleFetch(); }}
                margin="normal"
                variant="outlined"
              />
              <Button
                variant="contained"
                onClick={handleFetch}
                fullWidth
                sx={{ mt: 1 }}
                disabled={!cesta.trim() || fetchLoading}
                startIcon={fetchLoading ? <CircularProgress size={16} /> : undefined}
              >
                {fetchLoading ? 'Fetching...' : 'Fetch'}
              </Button>
              {fetchError && (
                <Alert severity="error" sx={{ mt: 1 }} onClose={() => setFetchError('')}>{fetchError}</Alert>
              )}

              {/* Client-side filters — only shown when there is variance */}
              {hasFilters && (
                <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  <Typography variant="subtitle2" color="text.secondary">Filter results</Typography>

                  {projectOptions.length > 1 && (
                    <FormControl fullWidth size="small">
                      <InputLabel>Project</InputLabel>
                      <Select
                        value={filterProject}
                        onChange={e => handleProjectFilterChange(e.target.value)}
                        label="Project"
                      >
                        <MenuItem value=""><em>— All —</em></MenuItem>
                        {projectOptions.map(p => (
                          <MenuItem key={p} value={p}>{p}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}

                  {versionOptions.length > 1 && (
                    <FormControl fullWidth size="small">
                      <InputLabel>Version / Branch</InputLabel>
                      <Select
                        value={filterVersion}
                        onChange={e => handleVersionFilterChange(e.target.value)}
                        label="Version / Branch"
                      >
                        <MenuItem value=""><em>— All —</em></MenuItem>
                        {versionOptions.map(v => (
                          <MenuItem key={v} value={v}>{v}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}

                  {deviceOptions.length > 1 && (
                    <FormControl fullWidth size="small">
                      <InputLabel>Device</InputLabel>
                      <Select
                        value={filterDevice}
                        onChange={e => setFilterDevice(e.target.value)}
                        label="Device"
                      >
                        <MenuItem value=""><em>— All —</em></MenuItem>
                        {deviceOptions.map(d => (
                          <MenuItem key={d} value={d}>{d}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Hash input */}
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography variant="h6">New Hash</Typography>
                <FormControlLabel
                  control={
                    <Switch
                      checked={autoCommit}
                      onChange={e => setAutoCommit(e.target.checked)}
                      size="small"
                    />
                  }
                  label="Auto commit & push"
                  labelPlacement="start"
                  sx={{ mr: 0 }}
                />
              </Box>
              <TextField
                fullWidth
                label="Enter hash"
                value={hash}
                onChange={e => setHash(e.target.value)}
                margin="normal"
                variant="outlined"
              />
              <Tooltip title={totalSelected === 0 ? 'Select at least one repository' : ''}>
                <span>
                  <Button
                    variant="contained"
                    onClick={handleHashChange}
                    fullWidth
                    sx={{ mt: 2 }}
                    disabled={totalSelected === 0 || !hash.trim() || loading}
                  >
                    {loading
                      ? <CircularProgress size={24} />
                      : `Change Hash (${totalSelected} repo${totalSelected !== 1 ? 's' : ''})`}
                  </Button>
                </span>
              </Tooltip>
            </CardContent>
          </Card>

          {successMessage && (
            <Alert severity="success" sx={{ mt: 2, whiteSpace: 'pre-line' }} onClose={() => setSuccessMessage('')}>
              {successMessage}
            </Alert>
          )}
          {warningMessage && (
            <Alert severity="warning" sx={{ mt: 2, whiteSpace: 'pre-line' }} onClose={() => setWarningMessage('')}>
              {warningMessage}
            </Alert>
          )}
          {errorMessage && (
            <Alert severity="error" sx={{ mt: 2 }} onClose={() => setErrorMessage('')}>
              {errorMessage}
            </Alert>
          )}

          {showCommitPush && (
            <Box sx={{ mt: 2 }}>
              <Button
                variant="contained"
                color="warning"
                fullWidth
                disabled={commitPushLoading}
                onClick={async () => {
                  try {
                    setCommitPushLoading(true);
                    setCommitPushMessage('');
                    setCommitPushError('');
                    const response = await api.commitAndPush(user?.email);
                    const { results, message } = response.data;
                    const succeeded = results.filter((r: any) => r.success);
                    const failed = results.filter((r: any) => !r.success);
                    if (failed.length > 0) {
                      setCommitPushError(
                        `${succeeded.length} committed, ${failed.length} failed:\n` +
                        failed.map((r: any) => `• ${r.project || 'unknown'}: ${r.error}`).join('\n')
                      );
                    } else {
                      setCommitPushMessage(results.length === 0 ? 'No pending changes to commit' : message);
                      setShowCommitPush(false);
                    }
                  } catch (e: any) {
                    setCommitPushError('Commit & Push failed: ' + (e.response?.data?.error || e.message));
                  } finally {
                    setCommitPushLoading(false);
                  }
                }}
                startIcon={commitPushLoading ? <CircularProgress size={16} /> : undefined}
              >
                {commitPushLoading ? 'Committing & Pushing...' : 'Commit & Push'}
              </Button>
              {commitPushMessage && (
                <Alert severity="success" sx={{ mt: 1 }} onClose={() => setCommitPushMessage('')}>
                  {commitPushMessage}
                </Alert>
              )}
              {commitPushError && (
                <Alert severity="error" sx={{ mt: 1, whiteSpace: 'pre-line' }} onClose={() => setCommitPushError('')}>
                  {commitPushError}
                </Alert>
              )}
            </Box>
          )}
        </Grid>
      </Grid>

      {/* Repository table */}
      {repositories.length > 0 && (
        <Box sx={{ mt: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <Typography variant="h6">
              Repositories — {totalSelected} of {repositories.length} selected
              {filteredRepos.length < repositories.length && ` (showing ${filteredRepos.length} after filter)`}
            </Typography>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button size="small" onClick={() => setSelectedRepos(new Set(repositories.map(r => r.id as number)))}>
                Select All
              </Button>
              <Button size="small" onClick={() => setSelectedRepos(new Set())}>
                Deselect All
              </Button>
            </Box>
          </Box>

          <Paper sx={{ width: '100%', overflow: 'auto', maxHeight: '500px' }}>
            <TableContainer>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">
                      <Checkbox
                        checked={allFilteredChecked}
                        indeterminate={someFilteredChecked && !allFilteredChecked}
                        onChange={handleToggleAll}
                      />
                    </TableCell>
                    <TableCell>Name</TableCell>
                    <TableCell>Path</TableCell>
                    <TableCell>Hash</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Project</TableCell>
                    <TableCell>Version</TableCell>
                    <TableCell>Device</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredRepos.map((repo, index) => (
                    <TableRow
                      key={index}
                      hover
                      selected={selectedRepos.has(repo.id as number)}
                      onClick={() => handleToggleRepo(repo.id as number)}
                      sx={{ cursor: 'pointer' }}
                    >
                      <TableCell padding="checkbox" onClick={e => e.stopPropagation()}>
                        <Checkbox
                          checked={selectedRepos.has(repo.id as number)}
                          onChange={() => handleToggleRepo(repo.id as number)}
                        />
                      </TableCell>
                      <TableCell>{repo.nazev}</TableCell>
                      <TableCell sx={{
                        fontFamily: 'monospace',
                        fontSize: '0.75rem',
                        maxWidth: '200px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}>
                        {repo.cesta}
                      </TableCell>
                      <TableCell sx={{
                        fontFamily: 'monospace',
                        fontSize: '0.75rem',
                        maxWidth: '130px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}>
                        {repo.hash}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{repo.datum}</TableCell>
                      <TableCell>{repo.projektNazev || '-'}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{repo.vetevVerze || '-'}</TableCell>
                      <TableCell>{repo.zarizeniNazev || '-'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Box>
      )}
    </Box>
  );
};
