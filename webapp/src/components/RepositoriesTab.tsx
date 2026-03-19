import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  CircularProgress,
  Alert,
  Collapse,
  IconButton,
  TextField,
  InputAdornment
} from '@mui/material';
import { Storage as StorageIcon, ExpandMore, ChevronRight, Search as SearchIcon } from '@mui/icons-material';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import type { PackageItem, RepoHashDetail } from '../types';

interface RepoGroup {
  hash: string;
  details: RepoHashDetail[];
}

const PAGE_SIZE = 20;

export const RepositoriesTab: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [packagesTotal, setPackagesTotal] = useState(0);
  const [packagesOffset, setPackagesOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const [expandedPackages, setExpandedPackages] = useState<Set<number>>(new Set());
  const [packageRepos, setPackageRepos] = useState<{ [key: number]: RepoGroup[] }>({});
  const [loadingRepos, setLoadingRepos] = useState<{ [key: number]: boolean }>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [activeSearch, setActiveSearch] = useState('');

  const sentinelRef = useRef<HTMLDivElement>(null);

  // Reset and reload when activeSearch or user changes
  useEffect(() => {
    setPackages([]);
    setPackagesOffset(0);
    setHasMore(true);
    loadPackages(activeSearch, 0, true);
  }, [activeSearch, user]);

  const loadPackages = async (search: string, offset: number, reset: boolean) => {
    try {
      if (reset) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError('');
      const res = user?.role === 'developer'
        ? await api.getPackages(user?.id, search, PAGE_SIZE, offset)
        : await api.getPackages(undefined, search, PAGE_SIZE, offset);
      const { items, total } = res.data;
      if (reset) {
        setPackages(items);
      } else {
        setPackages(prev => [...prev, ...items]);
      }
      setPackagesTotal(total);
      setPackagesOffset(offset + PAGE_SIZE);
      setHasMore(offset + PAGE_SIZE < total);
    } catch (err) {
      setError('Failed to load packages');
      console.error('Error loading packages:', err);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  // IntersectionObserver for infinite scroll
  const handleSentinel = useCallback((entries: IntersectionObserverEntry[]) => {
    if (entries[0].isIntersecting && hasMore && !loadingMore && !loading) {
      loadPackages(activeSearch, packagesOffset, false);
    }
  }, [hasMore, loadingMore, loading, activeSearch, packagesOffset]);

  useEffect(() => {
    const observer = new IntersectionObserver(handleSentinel, { threshold: 0.1 });
    if (sentinelRef.current) observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [handleSentinel]);

  const loadReposForPackage = async (pkgId: number) => {
    try {
      setLoadingRepos(prev => ({ ...prev, [pkgId]: true }));
      const res = user?.role === 'developer' ? await api.getRepositoriesByPackage(pkgId, user?.id) : await api.getRepositoriesByPackage(pkgId);
      const grouped: RepoGroup[] = [];
      res.data.forEach((r: RepoHashDetail) => {
        let item = grouped.find(g => g.hash === r.hash);
        if (!item) {
          item = { hash: r.hash, details: [] };
          grouped.push(item);
        }
        item.details.push({
          hash: r.hash,
          deviceName: r.deviceName,
          projectNazev: r.projectNazev,
          vetevVerze: r.vetevVerze
        });
      });
      setPackageRepos(prev => ({ ...prev, [pkgId]: grouped }));
    } catch (err) {
      setError('Failed to load repositories');
      console.error('Error loading repositories:', err);
    } finally {
      setLoadingRepos(prev => ({ ...prev, [pkgId]: false }));
    }
  };

  const togglePackage = async (pkg: PackageItem) => {
    if (!pkg.id) return;
    const newExpanded = new Set(expandedPackages);
    if (newExpanded.has(pkg.id)) {
      newExpanded.delete(pkg.id);
    } else {
      newExpanded.add(pkg.id);
      if (!packageRepos[pkg.id]) {
        await loadReposForPackage(pkg.id);
      }
    }
    setExpandedPackages(newExpanded);
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight={400} width="100%">
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ p: 3, width: '100%' }}>
        <Alert severity="error" onClose={() => setError('')}>{error}</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, width: '100%', minHeight: 'calc(100vh - 200px)' }}>
      <Typography variant="h5" gutterBottom>
        Packages ({packagesTotal})
      </Typography>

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
        {packages.map(pkg => {
          const pkgRepos = packageRepos[pkg.id] || [];
          const isExpanded = expandedPackages.has(pkg.id);
          const isLoading = loadingRepos[pkg.id];
          return (
            <Box key={pkg.id} sx={{ mb: 1 }}>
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
                onClick={() => togglePackage(pkg)}
              >
                <IconButton size="small" sx={{ mr: 1 }}>
                  {isExpanded ? <ExpandMore /> : <ChevronRight />}
                </IconButton>
                <StorageIcon sx={{ mr: 1, color: 'primary.main' }} />
                <Typography variant="body2" fontWeight={600} sx={{ mr: 2, color: 'primary.main' }}>
                  {pkg.nazev}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {pkg.cesta}
                </Typography>
                {isLoading && <CircularProgress size={16} sx={{ ml: 1 }} />}
              </Box>
              <Collapse in={isExpanded}>
                <Box sx={{ ml: 4, mt: 1 }}>
                  {pkgRepos.length > 0 ? (
                    <TableContainer component={Paper} variant="outlined" sx={{ width: '100%' }}>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell sx={{ minWidth: 150 }}>Hash</TableCell>
                            <TableCell sx={{ minWidth: 150 }}>Device</TableCell>
                            <TableCell sx={{ minWidth: 150 }}>Project</TableCell>
                            <TableCell sx={{ minWidth: 150 }}>Version - Branch</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {pkgRepos.map((group, idx) => (
                            <TableRow key={idx} hover>
                              <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{group.hash}</TableCell>
                              <TableCell>
                                {group.details.map((d, i) => (
                                  <Typography variant="body2" key={i}>{d.deviceName || '-'}</Typography>
                                ))}
                              </TableCell>
                              <TableCell>
                                {group.details.map((d, i) => (
                                  <Typography variant="body2" key={i}>{d.projectNazev || '-'}</Typography>
                                ))}
                              </TableCell>
                              <TableCell>
                                {group.details.map((d, i) => (
                                  <Typography variant="body2" key={i}>{d.vetevVerze || '-'}</Typography>
                                ))}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    <Paper variant="outlined" sx={{ p: 2, textAlign: 'center', width: '100%' }}>
                      <Typography variant="body2" color="text.secondary">
                        No usage found
                      </Typography>
                    </Paper>
                  )}
                </Box>
              </Collapse>
            </Box>
          );
        })}

        {/* Infinite scroll sentinel */}
        <div ref={sentinelRef} />
        {loadingMore && (
          <Box display="flex" justifyContent="center" py={2}>
            <CircularProgress size={24} />
          </Box>
        )}
        {!hasMore && packages.length > 0 && (
          <Typography variant="caption" color="text.secondary" display="block" textAlign="center" py={1}>
            All {packagesTotal} packages loaded
          </Typography>
        )}
        {packages.length === 0 && (
          <Typography color="text.secondary">No packages found</Typography>
        )}
      </Paper>
    </Box>
  );
};
