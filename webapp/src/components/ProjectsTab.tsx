import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Box,
  Paper,
  Typography,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Alert,
  Collapse,
  IconButton,
  TextField,
  InputAdornment,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Button,
  Snackbar
} from '@mui/material';
import {
  ExpandMore as ExpandMoreIcon,
  ChevronRight as ChevronRightIcon,
  Folder as FolderIcon,
  AccountTree as AccountTreeIcon,
  Dns as DnsIcon,
  Storage as StorageIcon,
  Delete as DeleteIcon,
  Search as SearchIcon
} from '@mui/icons-material';
import { api } from '../api';
import type { Project, VetevVerze, Zarizeni, Repozitar, DeleteConfirmState } from '../types';
import { useAuth } from '../AuthContext';

const PAGE_SIZE = 20;

export const ProjectsTab: React.FC = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsTotal, setProjectsTotal] = useState(0);
  const [projectsOffset, setProjectsOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [versions, setVersions] = useState<{ [key: number]: VetevVerze[] }>({});
  const [devices, setDevices] = useState<{ [key: number]: Zarizeni[] }>({});
  const [repositories, setRepositories] = useState<{ [key: number]: Repozitar[] }>({});
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [activeSearch, setActiveSearch] = useState('');

  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState>({
    open: false,
    entityType: 'project',
    entityId: 0,
    entityLabel: '',
    warningMessage: ''
  });
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Commit & Push
  const [commitPushLoading, setCommitPushLoading] = useState(false);
  const [commitPushSnackbar, setCommitPushSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({ open: false, message: '', severity: 'success' });

  // Expansion states
  const [expandedProjects, setExpandedProjects] = useState<Set<number>>(new Set());
  const [expandedVersions, setExpandedVersions] = useState<Set<number>>(new Set());
  const [expandedDevices, setExpandedDevices] = useState<Set<number>>(new Set());

  // Loading states
  const [loadingVersions, setLoadingVersions] = useState<{ [key: number]: boolean }>({});
  const [loadingDevices, setLoadingDevices] = useState<{ [key: number]: boolean }>({});
  const [loadingRepositories, setLoadingRepositories] = useState<{ [key: number]: boolean }>({});

  const sentinelRef = useRef<HTMLDivElement>(null);

  // Reset and reload when activeSearch or user changes
  useEffect(() => {
    setProjects([]);
    setProjectsOffset(0);
    setHasMore(true);
    loadProjects(activeSearch, 0, true);
  }, [activeSearch, user]);

  const loadProjects = async (search: string, offset: number, reset: boolean) => {
    try {
      if (reset) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError('');
      const response = await api.getProjects(user?.id, search, PAGE_SIZE, offset);
      const { items, total } = response.data;
      if (reset) {
        setProjects(items);
      } else {
        setProjects(prev => [...prev, ...items]);
      }
      setProjectsTotal(total);
      setProjectsOffset(offset + PAGE_SIZE);
      setHasMore(offset + PAGE_SIZE < total);
    } catch (err) {
      console.error('Error loading projects:', err);
      setError('Failed to load projects');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  // IntersectionObserver for infinite scroll
  const handleSentinel = useCallback((entries: IntersectionObserverEntry[]) => {
    if (entries[0].isIntersecting && hasMore && !loadingMore && !loading) {
      loadProjects(activeSearch, projectsOffset, false);
    }
  }, [hasMore, loadingMore, loading, activeSearch, projectsOffset]);

  useEffect(() => {
    const observer = new IntersectionObserver(handleSentinel, { threshold: 0.1 });
    if (sentinelRef.current) observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [handleSentinel]);

  const toggleProject = async (project: Project) => {
    if (!project.id) return;

    const newExpanded = new Set(expandedProjects);
    if (newExpanded.has(project.id)) {
      newExpanded.delete(project.id);
    } else {
      newExpanded.add(project.id);
      if (!versions[project.id]) {
        await loadVersions(project.id);
      }
    }
    setExpandedProjects(newExpanded);
  };

  const loadVersions = async (projectId: number) => {
    try {
      setLoadingVersions(prev => ({ ...prev, [projectId]: true }));

      const versionsResponse = await api.getVersions(projectId, user?.id);

      setVersions(prev => ({ ...prev, [projectId]: versionsResponse.data }));
    } catch (error) {
      console.error('Error loading versions:', error);
      setError(`Failed to load versions for project ${projectId}`);
    } finally {
      setLoadingVersions(prev => ({ ...prev, [projectId]: false }));
    }
  };

  const toggleVersion = async (projectId: number, version: VetevVerze) => {
    if (!version.id) return;

    const newExpanded = new Set(expandedVersions);
    if (newExpanded.has(version.id)) {
      newExpanded.delete(version.id);
    } else {
      newExpanded.add(version.id);
      if (!devices[version.id]) {
        await loadDevices(projectId, version);
      }
    }
    setExpandedVersions(newExpanded);
  };

  const loadDevices = async (projectId: number, version: VetevVerze) => {
    if (!version.id) return;

    try {
      setLoadingDevices(prev => ({ ...prev, [version.id!]: true }));

      const response = await api.getVersionId(version.vetev, version.verze, projectId);

      if (!response.data || response.data.length === 0) {
        throw new Error('No version ID found');
      }

      const versionId = response.data[0].id;

      const devicesResponse = await api.getDevices(versionId, user?.id);

      setDevices(prev => ({ ...prev, [version.id!]: devicesResponse.data }));
    } catch (error) {
      console.error('Error loading devices for version:', error);
      setError(`Failed to load devices for ${version.verze} - ${version.vetev}`);
    } finally {
      setLoadingDevices(prev => ({ ...prev, [version.id!]: false }));
    }
  };

  const toggleDevice = async (versionId: number, device: Zarizeni) => {
    if (!device.id) return;

    const newExpanded = new Set(expandedDevices);
    if (newExpanded.has(device.id)) {
      newExpanded.delete(device.id);
    } else {
      newExpanded.add(device.id);
      if (!repositories[device.id]) {
        await loadRepositories(versionId, device);
      }
    }
    setExpandedDevices(newExpanded);
  };

  const loadRepositories = async (versionId: number, device: Zarizeni) => {
    if (!device.id) return;

    try {
      setLoadingRepositories(prev => ({ ...prev, [device.id!]: true }));

      const response = await api.getDeviceId(versionId, device.nazev);

      if (!response.data || response.data.length === 0) {
        throw new Error('No device ID found');
      }

      const deviceId = response.data[0].id;

      const reposResponse = await api.getRepositoriesByDevice(deviceId, user?.id);

      setRepositories(prev => ({ ...prev, [device.id!]: reposResponse.data }));
    } catch (error) {
      console.error('Error loading repositories for device:', error);
      setError(`Failed to load repositories for ${device.nazev}`);
    } finally {
      setLoadingRepositories(prev => ({ ...prev, [device.id!]: false }));
    }
  };

  const handleDeleteProjectClick = (e: React.MouseEvent, project: Project) => {
    e.stopPropagation();
    setDeleteConfirm({
      open: true,
      entityType: 'project',
      entityId: project.id!,
      entityLabel: `${project.nazev} (${project.cesta})`,
      warningMessage: 'This will permanently delete the project and all its versions, devices, and repositories.'
    });
    setDeleteError('');
  };

  const handleDeleteVersionClick = (e: React.MouseEvent, version: VetevVerze) => {
    e.stopPropagation();
    setDeleteConfirm({
      open: true,
      entityType: 'version',
      entityId: version.id!,
      entityLabel: `${version.verze} / ${version.vetev}`,
      warningMessage: 'This will permanently delete the version/branch and all its devices and repositories.'
    });
    setDeleteError('');
  };

  const handleDeleteConfirm = async () => {
    if (!user?.id || !user?.email) return;
    try {
      setDeleteLoading(true);
      setDeleteError('');

      if (deleteConfirm.entityType === 'project') {
        await api.deleteProject(deleteConfirm.entityId, user.id, user.email);
        // Remove cleared states for deleted project
        setVersions(prev => {
          const next = { ...prev };
          delete next[deleteConfirm.entityId];
          return next;
        });
        // Reset and reload from scratch
        setProjects([]);
        setProjectsOffset(0);
        setHasMore(true);
        loadProjects(activeSearch, 0, true);
      } else {
        await api.deleteVersion(deleteConfirm.entityId, user.id, user.email);
        // Remove from local versions state without full reload
        setVersions(prev => {
          const next = { ...prev };
          for (const projectId in next) {
            next[projectId] = next[projectId].filter(v => v.id !== deleteConfirm.entityId);
          }
          return next;
        });
        setDevices(prev => {
          const next = { ...prev };
          delete next[deleteConfirm.entityId];
          return next;
        });
      }

      setDeleteConfirm(prev => ({ ...prev, open: false }));
    } catch (err: any) {
      console.error('Error deleting:', err);
      setDeleteError(err?.response?.data?.error || 'Delete failed');
    } finally {
      setDeleteLoading(false);
    }
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight={400}>
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error" onClose={() => setError('')}>{error}</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, width: '100%', minHeight: 'calc(100vh - 200px)' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
        <Typography variant="h5">
          Projects ({projectsTotal})
        </Typography>
        <Button
          variant="outlined"
          color="warning"
          size="small"
          disabled={commitPushLoading}
          startIcon={commitPushLoading ? <CircularProgress size={16} /> : undefined}
          onClick={async () => {
            try {
              setCommitPushLoading(true);
              const response = await api.commitAndPush(user?.email);
              const { results, message } = response.data;
              const failed = results.filter((r: any) => !r.success);
              if (failed.length > 0) {
                setCommitPushSnackbar({ open: true, message: `Some commits failed: ${failed.map((r: any) => r.project || r.error).join(', ')}`, severity: 'error' });
              } else {
                setCommitPushSnackbar({ open: true, message: results.length === 0 ? 'No pending changes' : message, severity: 'success' });
              }
            } catch (e: any) {
              setCommitPushSnackbar({ open: true, message: 'Commit & Push failed: ' + (e.response?.data?.error || e.message), severity: 'error' });
            } finally {
              setCommitPushLoading(false);
            }
          }}
        >
          {commitPushLoading ? 'Committing...' : 'Commit & Push'}
        </Button>
      </Box>

      <TextField
        fullWidth
        size="small"
        placeholder="Search by name or path... (press Enter)"
        value={searchQuery}
        onChange={e => setSearchQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') setActiveSearch(searchQuery); }}
        sx={{ mb: 2 }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          )
        }}
      />

      <Paper sx={{ p: 2, width: '100%' }}>
        {projects.length === 0 ? (
          <Typography color="text.secondary">No projects found</Typography>
        ) : (
          <Box>
            {projects.map((project) => {
              if (!project.id) return null;

              const projectVersions = versions[project.id] || [];
              const isProjectExpanded = expandedProjects.has(project.id);
              const isLoadingVersions = loadingVersions[project.id];

              return (
                <Box key={project.id} sx={{ mb: 1 }}>
                  {/* Project Row */}
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      p: 1,
                      cursor: 'pointer',
                      borderRadius: 1,
                      bgcolor: 'rgba(46, 125, 50, 0.08)',
                      border: '1px solid rgba(46, 125, 50, 0.15)',
                      '&:hover': { bgcolor: 'rgba(46, 125, 50, 0.12)' }
                    }}
                    onClick={() => toggleProject(project)}
                  >
                    <IconButton size="small" sx={{ mr: 1 }}>
                      {isProjectExpanded ? <ExpandMoreIcon /> : <ChevronRightIcon />}
                    </IconButton>
                    <FolderIcon sx={{ mr: 1, color: 'primary.main' }} />
                    <Typography variant="body2" fontWeight={600} sx={{ mr: 2, color: 'primary.main' }}>
                      {project.nazev}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', flexGrow: 1 }}>
                      {project.cesta}
                    </Typography>
                    {isLoadingVersions && (
                      <CircularProgress size={16} sx={{ ml: 1 }} />
                    )}
                    {isAdmin && (
                      <IconButton
                        size="small"
                        color="error"
                        onClick={e => handleDeleteProjectClick(e, project)}
                        sx={{ ml: 1 }}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    )}
                  </Box>

                  {/* Versions */}
                  <Collapse in={isProjectExpanded}>
                    <Box sx={{ ml: 4 }}>
                      {projectVersions.map((version) => {
                        if (!version.id) return null;

                        const versionDevices = devices[version.id] || [];
                        const isVersionExpanded = expandedVersions.has(version.id);
                        const isLoadingDevices = loadingDevices[version.id];

                        return (
                          <Box key={version.id} sx={{ mb: 1 }}>
                            {/* Version Row */}
                            <Box
                              sx={{
                                display: 'flex',
                                alignItems: 'center',
                                p: 1,
                                cursor: 'pointer',
                                borderRadius: 1,
                                bgcolor: 'rgba(25, 118, 210, 0.06)',
                                border: '1px solid rgba(25, 118, 210, 0.12)',
                                '&:hover': { bgcolor: 'rgba(25, 118, 210, 0.1)' }
                              }}
                              onClick={() => toggleVersion(project.id!, version)}
                            >
                              <IconButton size="small" sx={{ mr: 1 }}>
                                {isVersionExpanded ? <ExpandMoreIcon /> : <ChevronRightIcon />}
                              </IconButton>
                              <AccountTreeIcon sx={{ mr: 1, color: 'secondary.main' }} />
                              <Typography variant="body2" fontWeight={500} sx={{ mr: 2, color: 'secondary.main' }}>
                                {version.verze}
                              </Typography>
                              <Typography variant="caption" sx={{ color: 'text.secondary', flexGrow: 1 }}>
                                {version.vetev}
                              </Typography>
                              {isLoadingDevices && (
                                <CircularProgress size={14} sx={{ ml: 1 }} />
                              )}
                              {isAdmin && (
                                <IconButton
                                  size="small"
                                  color="error"
                                  onClick={e => handleDeleteVersionClick(e, version)}
                                  sx={{ ml: 1 }}
                                >
                                  <DeleteIcon fontSize="small" />
                                </IconButton>
                              )}
                            </Box>

                            {/* Devices */}
                            <Collapse in={isVersionExpanded}>
                              <Box sx={{ ml: 4 }}>
                                {versionDevices.map((device) => {
                                  if (!device.id) return null;

                                  const deviceRepos = repositories[device.id] || [];
                                  const isDeviceExpanded = expandedDevices.has(device.id);
                                  const isLoadingRepos = loadingRepositories[device.id];

                                  return (
                                    <Box key={device.id} sx={{ mb: 1 }}>
                                      {/* Device Row */}
                                      <Box
                                        sx={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          p: 1,
                                          cursor: 'pointer',
                                          borderRadius: 1,
                                          bgcolor: 'rgba(158, 158, 158, 0.05)',
                                          border: '1px solid rgba(158, 158, 158, 0.1)',
                                          '&:hover': { bgcolor: 'rgba(158, 158, 158, 0.08)' }
                                        }}
                                        onClick={() => toggleDevice(version.id!, device)}
                                      >
                                        <IconButton size="small" sx={{ mr: 1 }}>
                                          {isDeviceExpanded ? <ExpandMoreIcon /> : <ChevronRightIcon />}
                                        </IconButton>
                                        <DnsIcon sx={{ mr: 1, color: 'text.secondary' }} />
                                        <Typography variant="body2" fontWeight={500} sx={{ mr: 2 }}>
                                          {device.nazev}
                                        </Typography>
                                        <Box sx={{ display: 'flex', gap: 2 }}>
                                          <Typography variant="caption" color="text.secondary">
                                            {device.nazev_xml_soubor}
                                          </Typography>
                                          <Typography variant="caption" color="text.secondary">
                                            {device.nazev_files_soubor}
                                          </Typography>
                                        </Box>
                                        {isLoadingRepos && (
                                          <CircularProgress size={14} sx={{ ml: 1 }} />
                                        )}
                                      </Box>

                                      {/* Repositories Table */}
                                      <Collapse in={isDeviceExpanded}>
                                        <Box sx={{ ml: 4, mt: 1 }}>
                                          {deviceRepos.length > 0 ? (
                                            <TableContainer component={Paper} variant="outlined" sx={{ width: '100%' }}>
                                              <Table size="small" sx={{ minWidth: 650 }}>
                                                <TableHead>
                                                  <TableRow>
                                                    <TableCell sx={{ minWidth: 120 }}>Name</TableCell>
                                                    <TableCell sx={{ minWidth: 200 }}>Path</TableCell>
                                                    <TableCell sx={{ minWidth: 150 }}>Hash</TableCell>
                                                    <TableCell sx={{ minWidth: 130 }}>Date</TableCell>
                                                  </TableRow>
                                                </TableHead>
                                                <TableBody>
                                                  {deviceRepos.map((repo, index) => (
                                                    <TableRow key={index} hover>
                                                      <TableCell>
                                                        <Box display="flex" alignItems="center">
                                                          <StorageIcon sx={{ mr: 1, fontSize: 16, color: 'text.secondary' }} />
                                                          <Typography variant="body2">{repo.nazev}</Typography>
                                                        </Box>
                                                      </TableCell>
                                                      <TableCell sx={{
                                                        fontFamily: 'monospace',
                                                        fontSize: '0.75rem',
                                                        maxWidth: '300px',
                                                        overflow: 'hidden',
                                                        textOverflow: 'ellipsis',
                                                        whiteSpace: 'nowrap'
                                                      }}>
                                                        {repo.cesta}
                                                      </TableCell>
                                                      <TableCell sx={{
                                                        fontFamily: 'monospace',
                                                        fontSize: '0.75rem',
                                                        color: 'text.secondary',
                                                        maxWidth: '200px',
                                                        overflow: 'hidden',
                                                        textOverflow: 'ellipsis'
                                                      }}>
                                                        {repo.hash}
                                                      </TableCell>
                                                      <TableCell>
                                                        <Typography variant="body2" fontSize="0.75rem">
                                                          {repo.datum}
                                                        </Typography>
                                                      </TableCell>
                                                    </TableRow>
                                                  ))}
                                                </TableBody>
                                              </Table>
                                            </TableContainer>
                                          ) : (
                                            <Paper variant="outlined" sx={{ p: 2, textAlign: 'center', width: '100%' }}>
                                              <Typography variant="body2" color="text.secondary">
                                                No repositories found
                                              </Typography>
                                            </Paper>
                                          )}
                                        </Box>
                                      </Collapse>
                                    </Box>
                                  );
                                })}
                              </Box>
                            </Collapse>
                          </Box>
                        );
                      })}
                    </Box>
                  </Collapse>
                </Box>
              );
            })}
          </Box>
        )}

        {/* Infinite scroll */}
        <div ref={sentinelRef} />
        {loadingMore && (
          <Box display="flex" justifyContent="center" py={2}>
            <CircularProgress size={24} />
          </Box>
        )}
        {!hasMore && projects.length > 0 && (
          <Typography variant="caption" color="text.secondary" display="block" textAlign="center" py={1}>
            All {projectsTotal} projects loaded
          </Typography>
        )}
      </Paper>

      {/* Delete confirmation dialog */}
      <Dialog open={deleteConfirm.open} onClose={() => !deleteLoading && setDeleteConfirm(prev => ({ ...prev, open: false }))}>
        <DialogTitle>Confirm Delete</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Are you sure you want to delete <strong>{deleteConfirm.entityLabel}</strong>?
          </DialogContentText>
          <DialogContentText sx={{ mt: 1, color: 'warning.main' }}>
            {deleteConfirm.warningMessage}
          </DialogContentText>
          {deleteError && (
            <Alert severity="error" sx={{ mt: 2 }}>{deleteError}</Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirm(prev => ({ ...prev, open: false }))} disabled={deleteLoading}>
            Cancel
          </Button>
          <Button onClick={handleDeleteConfirm} color="error" variant="contained" disabled={deleteLoading}>
            {deleteLoading ? <CircularProgress size={20} /> : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Commit & Push snackbar */}
      <Snackbar
        open={commitPushSnackbar.open}
        autoHideDuration={5000}
        onClose={() => setCommitPushSnackbar(prev => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={commitPushSnackbar.severity}
          onClose={() => setCommitPushSnackbar(prev => ({ ...prev, open: false }))}
        >
          {commitPushSnackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};
