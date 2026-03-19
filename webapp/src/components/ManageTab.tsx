import React, { useState, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Alert,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  CircularProgress
} from '@mui/material';
import Grid from '@mui/material/Grid';
import { Add as AddIcon, Folder as ProjectIcon, AccountTree as BranchIcon } from '@mui/icons-material';
import { api } from '../api';
import type { Project } from '../types';
import { useAuth } from '../AuthContext';

export const ManageTab: React.FC = () => {
  const { user } = useAuth();

  const [projectName, setProjectName] = useState('');
  const [projectPath, setProjectPath] = useState('');
  const [projectLoading, setProjectLoading] = useState(false);
  const [projectSuccess, setProjectSuccess] = useState('');
  const [projectError, setProjectError] = useState('');

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState('');
  const [versionNumber, setVersionNumber] = useState('');
  const [branchName, setBranchName] = useState('');
  const [versionLoading, setVersionLoading] = useState(false);
  const [versionSuccess, setVersionSuccess] = useState('');
  const [versionError, setVersionError] = useState('');
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [updateLoading, setUpdateLoading] = useState(false);
  const [updateError, setUpdateError] = useState('');
  const [updateSuccess, setUpdateSuccess] = useState('');

  const [importProject, setImportProject] = useState('');
  const [importVersions, setImportVersions] = useState<any[]>([]);
  const [importVersion, setImportVersion] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState('');
  const [importSuccess, setImportSuccess] = useState('');

  useEffect(() => {
    if (user?.role === 'developer') return;
    loadProjects();
  }, [user]);

  const loadProjects = async () => {
    try {
      setLoadingProjects(true);
      const response = await api.getProjects(user?.id, '', 1000, 0);
      setProjects(response.data.items);
    } catch (error) {
      console.error('Error loading projects:', error);
    } finally {
      setLoadingProjects(false);
    }
  };

  const handleCreateProject = async () => {
    if (!projectName.trim() || !projectPath.trim()) {
      setProjectError('Both project name and path are required');
      return;
    }

    try {
      setProjectLoading(true);
      setProjectError('');
      setProjectSuccess('');

      await api.createProject(projectName, projectPath, user?.email);

      setProjectSuccess('Project created successfully!');
      setProjectName('');
      setProjectPath('');
      await loadProjects();
    } catch (error: unknown) {
      console.error('Error creating project:', error);
      const err = error as { response?: { status?: number; data?: { error?: string } } };
      if (err.response?.status === 409) {
        setProjectError(
          err.response.data?.error || 'Project already exists'
        );
      } else {
        setProjectError('Error creating project');
      }
    } finally {
      setProjectLoading(false);
    }
  };

  const handleCreateVersion = async () => {
    if (!selectedProject || !versionNumber.trim() || !branchName.trim()) {
      setVersionError('All fields are required');
      return;
    }

    try {
      setVersionLoading(true);
      setVersionError('');
      setVersionSuccess('');

      await api.createVersion(
        versionNumber,
        branchName,
        parseInt(selectedProject),
        user?.email
      );

      setVersionSuccess('Version/Branch created successfully! Use "Specific Import" to import data.');
      setSelectedProject('');
      setVersionNumber('');
      setBranchName('');
    } catch (error: unknown) {
      console.error('Error creating version:', error);
      const err = error as { response?: { status?: number; data?: { error?: string } } };
      if (err.response?.status === 409) {
        setVersionError(
          err.response.data?.error || 'Version/Branch already exists'
        );
      } else {
        setVersionError('Error creating version');
      }
    } finally {
      setVersionLoading(false);
    }
  };

  const handleUpdate = async () => {
    try {
      setUpdateLoading(true);
      setUpdateError('');
      setUpdateSuccess('');
      await api.runUpdateScript('', '', 0, true, user?.email); // true = "update all"
      setUpdateSuccess('Update completed');
    } catch (error) {
      console.error('Error updating:', error);
      setUpdateError('Update failed');
    } finally {
      setUpdateLoading(false);
    }
  };

  const loadVersionsForImport = async (projectId: string) => {
    try {
      const response = await api.getVersions(parseInt(projectId), user?.id);
      setImportVersions(response.data);
    } catch (error) {
      console.error('Error loading versions:', error);
      setImportVersions([]);
    }
  };

  const handleImportProjectChange = (projectId: string) => {
    setImportProject(projectId);
    setImportVersion('');
    if (projectId) {
      loadVersionsForImport(projectId);
    } else {
      setImportVersions([]);
    }
  };

  const handleSpecificImport = async () => {
    if (!importProject || !importVersion) {
      setImportError('Both project and version are required');
      return;
    }

    try {
      setImportLoading(true);
      setImportError('');
      setImportSuccess('');

      await api.runSpecificImport(parseInt(importProject), parseInt(importVersion), user?.email);
      setImportSuccess('Import completed successfully');
      setImportProject('');
      setImportVersion('');
      setImportVersions([]);
    } catch (error) {
      console.error('Error importing:', error);
      setImportError('Import failed');
    } finally {
      setImportLoading(false);
    }
  };

  if (user?.role === 'developer') {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">You do not have permission to view this page.</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, width: '100%', minHeight: 'calc(100vh - 200px)' }}>
      <Typography variant="h5" gutterBottom>
        Project Management
      </Typography>

      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>
        <Button
          variant="outlined"
          onClick={handleUpdate}
          disabled={updateLoading}
        >
          {updateLoading ? 'Updating All Projects...' : 'Update All'}
        </Button>
      </Box>

      {updateSuccess && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setUpdateSuccess('')}>
          {updateSuccess}
        </Alert>
      )}
      {updateError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setUpdateError('')}>
          {updateError}
        </Alert>
      )}
      
      <Grid container spacing={4} sx={{ width: '100%' }}>
        {/* Create New Project */}
        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: 'fit-content' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <ProjectIcon sx={{ mr: 1, color: 'primary.main' }} />
                <Typography variant="h6">Create New Project</Typography>
              </Box>
              
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <TextField
                  fullWidth
                  label="Project Name"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  variant="outlined"
                  placeholder="e.g., E-Commerce Platform"
                />
                
                <TextField
                  fullWidth
                  label="Project Path"
                  value={projectPath}
                  onChange={(e) => setProjectPath(e.target.value)}
                  variant="outlined"
                  placeholder="e.g., web/ecommerce-platform"
                />
                
                <Button 
                  variant="contained" 
                  onClick={handleCreateProject}
                  disabled={projectLoading || !projectName.trim() || !projectPath.trim()}
                  startIcon={projectLoading ? <CircularProgress size={20} /> : <AddIcon />}
                  sx={{ mt: 1 }}
                >
                  {projectLoading ? 'Creating...' : 'Create Project'}
                </Button>
              </Box>
              
              {projectSuccess && (
                <Alert severity="success" sx={{ mt: 2 }} onClose={() => setProjectSuccess('')}>
                  {projectSuccess}
                </Alert>
              )}
              {projectError && (
                <Alert severity="error" sx={{ mt: 2 }} onClose={() => setProjectError('')}>
                  {projectError}
                </Alert>
              )}
            </CardContent>
          </Card>
        </Grid>
        
        {/* Create New Version/Branch */}
        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: 'fit-content' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <BranchIcon sx={{ mr: 1, color: 'secondary.main' }} />
                <Typography variant="h6">Create New Version/Branch</Typography>
              </Box>
              
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <FormControl fullWidth>
                  <InputLabel>Select Project</InputLabel>
                  <Select
                    value={selectedProject}
                    onChange={(e) => setSelectedProject(e.target.value)}
                    label="Select Project"
                    disabled={loadingProjects}
                  >
                    {projects.map((project) => (
                      <MenuItem key={project.id} value={project.id.toString()}>
                        {project.nazev} ({project.cesta})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                
                <TextField
                  fullWidth
                  label="Version Number"
                  value={versionNumber}
                  onChange={(e) => setVersionNumber(e.target.value)}
                  variant="outlined"
                  placeholder="e.g., 1.0.0"
                />
                
                <TextField
                  fullWidth
                  label="Branch Name"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  variant="outlined"
                  placeholder="e.g., main, develop, feature/new-feature"
                />
                
                <Button 
                  variant="contained" 
                  onClick={handleCreateVersion}
                  disabled={versionLoading || !selectedProject || !versionNumber.trim() || !branchName.trim()}
                  startIcon={versionLoading ? <CircularProgress size={20} /> : <AddIcon />}
                  sx={{ mt: 1 }}
                >
                  {versionLoading ? 'Creating...' : 'Create Version/Branch'}
                </Button>
              </Box>
              
              {versionSuccess && (
                <Alert severity="success" sx={{ mt: 2 }} onClose={() => setVersionSuccess('')}>
                  {versionSuccess}
                </Alert>
              )}
              {versionError && (
                <Alert severity="error" sx={{ mt: 2 }} onClose={() => setVersionError('')}>
                  {versionError}
                </Alert>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Specific Project-Version Import Section */}
      <Box sx={{ mt: 4 }}>
        <Typography variant="h6" gutterBottom>
          Import Specific Project-Version
        </Typography>
        
        <Card>
          <CardContent>
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 4 }}>
                <FormControl fullWidth>
                  <InputLabel>Select Project</InputLabel>
                  <Select
                    value={importProject}
                    onChange={(e) => handleImportProjectChange(e.target.value)}
                    label="Select Project"
                    disabled={loadingProjects}
                  >
                    {projects.map((project) => (
                      <MenuItem key={project.id} value={project.id.toString()}>
                        {project.nazev} ({project.cesta})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              
              <Grid size={{ xs: 12, md: 4 }}>
                <FormControl fullWidth>
                  <InputLabel>Select Version</InputLabel>
                  <Select
                    value={importVersion}
                    onChange={(e) => setImportVersion(e.target.value)}
                    label="Select Version"
                    disabled={!importProject || importVersions.length === 0}
                  >
                    {importVersions.map((version) => (
                      <MenuItem key={version.id} value={version.id.toString()}>
                        {version.verze} ({version.vetev})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              
              <Grid size={{ xs: 12, md: 4 }}>
                <Button
                  fullWidth
                  variant="contained"
                  onClick={handleSpecificImport}
                  disabled={importLoading || !importProject || !importVersion}
                  sx={{ height: '56px' }}
                >
                  {importLoading ? <CircularProgress size={20} /> : 'Import'}
                </Button>
              </Grid>
            </Grid>

            {importSuccess && (
              <Alert severity="success" sx={{ mt: 2 }} onClose={() => setImportSuccess('')}>
                {importSuccess}
              </Alert>
            )}
            {importError && (
              <Alert severity="error" sx={{ mt: 2 }} onClose={() => setImportError('')}>
                {importError}
              </Alert>
            )}
          </CardContent>
        </Card>
      </Box>
    </Box>
  );
};