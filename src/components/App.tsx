"use client";

import dynamic from "next/dynamic";
import { AnimatePresence, motion, useDragControls, useMotionValue, useTransform, animate } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import PullToRefresh from "./PullToRefresh";
import { playClock, usePlayClock } from "@/lib/playClock";
import {
  DEMO_PROJECTS,
  EMPTY_ME_PROFILE,
  SCENE_ARTISTS,
  STANDBY_PROJECT,
  STANDBY_TRACK,
  projectArtistLabel,
  VISIBILITY_LABEL,
  VISIBILITY_HINT,
  nextVisibility,
  type ProjectVisibility,
  type ArtistProfile,
  type ProducerDropItem,
  type ProducerDropKind,
  type Project,
  type ProjectType,
  type ProjectVideoClip,
  type Track,
} from "@/lib/mock";
import { sfx, setLosslessFallback, isLosslessBlocked, setNextUp } from "@/lib/sfx";
import { useRemotePlayer, type RemoteCommand, type TvMedia } from "@/lib/remotePlayer";
import FriendsActivity, { readShareActivity, SHARE_KEY } from "@/components/FriendsActivity";
import DirectMessages, { DmPolicyField } from "@/components/DirectMessages";
import { InstallAppCard } from "@/components/InstallApp";
import { useProducerExample } from "@/lib/examples";
import UserNotices from "@/components/UserNotices";
import AudioQualityField from "@/components/AudioQualityField";
import { installErrorLogging, setErrorUser, logClientError } from "@/lib/errorLog";
import TrackBoard, { BoardCountdown, PlayCountsField, type BoardTrack } from "@/components/TrackBoard";
import { useDmInbox, type DmPerson, type DmTrack } from "@/lib/dms";
import type { QueueEntry, RepeatMode } from "./PerformativePlayer";
import {
  supabase,
  fetchUserProjectsFromSupabase,
  fetchCommunityProfilesFromSupabase,
  purgeOldAudioCopies,
  hasTransientMedia,
  saveUserProfileToSupabase,
  saveProjectToSupabase,
  deleteTrackFromSupabase,
  deleteProjectFromSupabase,
  uploadMediaToSupabase,
  toggleSavedProjectInSupabase,
  fetchSavedProjectIdsFromSupabase,
  mergePersistedUrls,
  fastCacheGet,
  fastCacheSet,
  resolveTrackAudioUrl,
  reportActivity,
  resolveLosslessUrl,
  wantLossless,
  toDbId,
  compressImageBlobToDataUrl,
  resolveOriginalAudioUrl,
  fetchProjectFolders,
  createProjectFolder,
  renameProjectFolder,
  deleteProjectFolder,
  setProjectFolderInDb,
  fetchFolderItems,
  type ProjectFolder,
  pendingUploadsCount,
  onPendingUploadsChange,
  isLosslessAudioUrl,
  optimizeExistingTrackAudio,
  hydrateProjectsAudioInBackground,
  makeProjectInviteToken,
  verifyProjectInviteToken,
  createProjectShareToken,
  redeemProjectShareToken,
  getProjectShareByToken,
  fetchMyShareMemberships,
  saveSharedTrackMeta,
  addProjectCollaborator,
  listProjectCollaborators,
  removeProjectCollaborator,
  fetchCoauthors,
  fetchSocialLists,
  setFollowing,
  rejectFriendRequest,
  removeFriend,
  type SocialLists,
  type ProjectCollaborator,
  isLegacyInviteToken,
  type ProjectInviteRole,
} from "@/lib/supabase";
import {
  validateInviteCode,
  consumeInviteCode,
  canCreateProfile,
  getPendingInviteCode,
  extractInviteCode,
  setPendingInviteCode,
  getOrGenerateUserInvites,
} from "@/lib/invites";
import { InviteFriendsModal, WelcomeInviteModal } from "./InviteFriendsModal";
import { analyzeAudioFile, downloadTrackAudio } from "@/lib/audioAnalysis";
import { useCoverCrop } from "./CoverCropper";
import { GlobalSearch } from "./GlobalSearch";
import OnboardingScreen from "./OnboardingScreen";
import NotificationBell from "./NotificationBell";
import "./board-polish.css";
import "./ui-refresh.css";
import "./motion.css";
import "./album-view.css";

const MacInstallerUpload = dynamic(() => import("./MacInstallerUpload"), { ssr: false });
const DiscSpinner3D = dynamic(() => import("./DiscSpinner3D"), { ssr: false });
// Reproductor grande: carga manual (sin Suspense de next/dynamic, que demoraba ~1 s la primera apertura)
type PerformativePlayerComp = typeof import("./PerformativePlayer").default;
let performativePlayerCache: PerformativePlayerComp | null = null;
const loadPerformativePlayer = () =>
  import("./PerformativePlayer").then((m) => (performativePlayerCache = m.default));
const ManifoldLibrary3D = dynamic(() => import("./ManifoldLibrary3D"), { ssr: false });
const CreateProjectScreen = dynamic(() => import("./CreateProjectScreen"), { ssr: false });
const ImportFoldersModal = dynamic(() => import("./ImportFoldersModal"), { ssr: false });
const LandingScene = dynamic(() => import("./LandingScene"), { ssr: false });
const SnippetRecorder = dynamic(() => import("./SnippetRecorder"), { ssr: false });

type ScreenTab = "inicio" | "subir" | "biblioteca" | "perfil" | "crear-proyecto";

const PRODUCER_DROP_KINDS: ("Todos" | ProducerDropKind)[] = [
  "Todos",
  "Beatpost",
  "Soundkit",
  "Drumkit",
  "Loopkit",
  "Catálogo de Beats",
];

const LIKED_PROJECT_ID = "__tus-me-gusta__";
const LIKED_COVER = "data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20viewBox%3D%270%200%20600%20600%27%3E%3Cdefs%3E%3CradialGradient%20id%3D%27g%27%20cx%3D%2750%25%27%20cy%3D%2745%25%27%20r%3D%2772%25%27%3E%3Cstop%20offset%3D%270%27%20stop-color%3D%27%23232328%27/%3E%3Cstop%20offset%3D%27.55%27%20stop-color%3D%27%230b0b0d%27/%3E%3Cstop%20offset%3D%271%27%20stop-color%3D%27%23000%27/%3E%3C/radialGradient%3E%3CradialGradient%20id%3D%27h%27%20cx%3D%2750%25%27%20cy%3D%2750%25%27%20r%3D%2750%25%27%3E%3Cstop%20offset%3D%270%27%20stop-color%3D%27%23fff%27%20stop-opacity%3D%27.22%27/%3E%3Cstop%20offset%3D%271%27%20stop-color%3D%27%23fff%27%20stop-opacity%3D%270%27/%3E%3C/radialGradient%3E%3C/defs%3E%3Crect%20width%3D%27600%27%20height%3D%27600%27%20fill%3D%27url%28%23g%29%27/%3E%3Ccircle%20cx%3D%27300%27%20cy%3D%27300%27%20r%3D%27240%27%20fill%3D%27url%28%23h%29%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.6%3B1%3B.6%27%20dur%3D%272.4s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Cg%20transform%3D%27rotate%28-18%20300%20300%29%27%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-0.00s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-0.00s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-0.00s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-0.29s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-0.29s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-0.29s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-0.58s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-0.58s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-0.58s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-0.87s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-0.87s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-0.87s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-1.15s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-1.15s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-1.15s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-1.44s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-1.44s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-1.44s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-1.73s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-1.73s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-1.73s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-2.02s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-2.02s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-2.02s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-2.31s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-2.31s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-2.31s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-2.60s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-2.60s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-2.60s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-2.88s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-2.88s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-2.88s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-3.17s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-3.17s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-3.17s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-3.46s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-3.46s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-3.46s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-3.75s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-3.75s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-3.75s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-4.04s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-4.04s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-4.04s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-4.33s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-4.33s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-4.33s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-4.62s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-4.62s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-4.62s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-4.90s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-4.90s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-4.90s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-5.19s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-5.19s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-5.19s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-5.48s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-5.48s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-5.48s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-5.77s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-5.77s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-5.77s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-6.06s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-6.06s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-6.06s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-6.35s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-6.35s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-6.35s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-6.63s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-6.63s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-6.63s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-6.92s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-6.92s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-6.92s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%277.5s%27%20begin%3D%27-7.21s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M65%2C300%20a235%2C75.2%200%201%2C0%20470%2C0%20a235%2C75.2%200%201%2C0%20-470%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-7.21s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%277.5s%27%20begin%3D%27-7.21s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3C/g%3E%3Cg%20transform%3D%27rotate%2822%20300%20300%29%27%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-0.00s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-0.00s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-0.00s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-0.43s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-0.43s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-0.43s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-0.86s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-0.86s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-0.86s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-1.30s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-1.30s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-1.30s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-1.73s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-1.73s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-1.73s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-2.16s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-2.16s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-2.16s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-2.59s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-2.59s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-2.59s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-3.02s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-3.02s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-3.02s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-3.45s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-3.45s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-3.45s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-3.89s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-3.89s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-3.89s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-4.32s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-4.32s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-4.32s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-4.75s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-4.75s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-4.75s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-5.18s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-5.18s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-5.18s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-5.61s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-5.61s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-5.61s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-6.05s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-6.05s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-6.05s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-6.48s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-6.48s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-6.48s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-6.91s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-6.91s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-6.91s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-7.34s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-7.34s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-7.34s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-7.77s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-7.77s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-7.77s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-8.20s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-8.20s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-8.20s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-8.64s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-8.64s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-8.64s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%279.5s%27%20begin%3D%27-9.07s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M95%2C300%20a205%2C86.1%200%201%2C0%20410%2C0%20a205%2C86.1%200%201%2C0%20-410%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-9.07s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%279.5s%27%20begin%3D%27-9.07s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3C/g%3E%3Cg%20transform%3D%27rotate%284%20300%20300%29%27%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%270.00s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%270.00s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%270.00s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-0.67s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-0.67s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-0.67s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-1.33s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-1.33s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-1.33s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-2.00s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-2.00s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-2.00s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-2.67s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-2.67s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-2.67s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-3.33s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-3.33s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-3.33s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-4.00s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-4.00s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-4.00s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-4.67s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-4.67s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-4.67s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-5.33s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-5.33s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-5.33s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-6.00s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-6.00s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-6.00s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-6.67s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-6.67s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.7%3B3.2%3B2.7%3B1.4%3B1.0%3B1.4%3B2.7%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-6.67s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-7.33s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-7.33s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-7.33s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-8.00s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-8.00s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-8.00s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-8.67s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-8.67s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-8.67s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-9.33s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-9.33s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-9.33s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%272.4%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-10.00s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-10.00s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%273.2%3B3.8%3B3.2%3B1.7%3B1.2%3B1.7%3B3.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-10.00s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%271.6%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-10.67s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-10.67s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%272.2%3B2.6%3B2.2%3B1.1%3B0.8%3B1.1%3B2.2%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-10.67s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20r%3D%273%27%20fill%3D%27%23fff%27%3E%3CanimateMotion%20dur%3D%2712s%27%20begin%3D%27-11.33s%27%20repeatCount%3D%27indefinite%27%20path%3D%27M35%2C300%20a265%2C58.3%200%201%2C0%20530%2C0%20a265%2C58.3%200%201%2C0%20-530%2C0%27/%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%27.95%3B1%3B.95%3B.18%3B.08%3B.18%3B.95%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-11.33s%27%20repeatCount%3D%27indefinite%27/%3E%3Canimate%20attributeName%3D%27r%27%20values%3D%274.1%3B4.8%3B4.1%3B2.1%3B1.5%3B2.1%3B4.1%27%20keyTimes%3D%270%3B.25%3B.5%3B.6%3B.75%3B.9%3B1%27%20dur%3D%2712s%27%20begin%3D%27-11.33s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3C/g%3E%3Ccircle%20cx%3D%27445%27%20cy%3D%2786%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.63%3B0%27%20dur%3D%273.8s%27%20begin%3D%270.0s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27125%27%20cy%3D%27305%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.59%3B0%27%20dur%3D%273.9s%27%20begin%3D%271.7s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27241%27%20cy%3D%27574%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.80%3B0%27%20dur%3D%272.7s%27%20begin%3D%273.9s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27190%27%20cy%3D%27516%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.70%3B0%27%20dur%3D%272.5s%27%20begin%3D%274.0s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27343%27%20cy%3D%2744%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.79%3B0%27%20dur%3D%272.5s%27%20begin%3D%271.0s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27204%27%20cy%3D%27186%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.72%3B0%27%20dur%3D%272.2s%27%20begin%3D%270.8s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%2729%27%20cy%3D%27226%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.64%3B0%27%20dur%3D%273.1s%27%20begin%3D%273.8s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27342%27%20cy%3D%27505%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.51%3B0%27%20dur%3D%273.6s%27%20begin%3D%271.2s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27362%27%20cy%3D%27426%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.50%3B0%27%20dur%3D%273.8s%27%20begin%3D%273.8s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27552%27%20cy%3D%27514%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.45%3B0%27%20dur%3D%272.2s%27%20begin%3D%270.2s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27307%27%20cy%3D%27163%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.81%3B0%27%20dur%3D%273.8s%27%20begin%3D%271.0s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27354%27%20cy%3D%27184%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.46%3B0%27%20dur%3D%274.3s%27%20begin%3D%273.9s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27365%27%20cy%3D%2762%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.41%3B0%27%20dur%3D%274.3s%27%20begin%3D%270.8s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27171%27%20cy%3D%27270%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.67%3B0%27%20dur%3D%272.1s%27%20begin%3D%271.1s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27565%27%20cy%3D%2772%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.73%3B0%27%20dur%3D%274.2s%27%20begin%3D%273.9s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%2799%27%20cy%3D%2740%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.56%3B0%27%20dur%3D%273.2s%27%20begin%3D%271.4s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%2739%27%20cy%3D%27355%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.56%3B0%27%20dur%3D%273.2s%27%20begin%3D%272.9s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27580%27%20cy%3D%2762%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.87%3B0%27%20dur%3D%272.9s%27%20begin%3D%270.2s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27433%27%20cy%3D%2793%27%20r%3D%271%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.85%3B0%27%20dur%3D%272.9s%27%20begin%3D%272.7s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27508%27%20cy%3D%27254%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.71%3B0%27%20dur%3D%274.2s%27%20begin%3D%272.3s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27361%27%20cy%3D%2765%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.61%3B0%27%20dur%3D%272.3s%27%20begin%3D%271.0s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27205%27%20cy%3D%27543%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.82%3B0%27%20dur%3D%273.5s%27%20begin%3D%271.8s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%2767%27%20cy%3D%27440%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.41%3B0%27%20dur%3D%272.8s%27%20begin%3D%270.4s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27556%27%20cy%3D%2783%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.85%3B0%27%20dur%3D%273.7s%27%20begin%3D%271.9s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27226%27%20cy%3D%27100%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.85%3B0%27%20dur%3D%272.5s%27%20begin%3D%270.7s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27519%27%20cy%3D%27203%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.80%3B0%27%20dur%3D%272.6s%27%20begin%3D%272.5s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27443%27%20cy%3D%27132%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.56%3B0%27%20dur%3D%273.0s%27%20begin%3D%272.3s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%2796%27%20cy%3D%27298%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.54%3B0%27%20dur%3D%273.8s%27%20begin%3D%273.8s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27115%27%20cy%3D%27272%27%20r%3D%271%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.59%3B0%27%20dur%3D%274.3s%27%20begin%3D%273.3s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27421%27%20cy%3D%27491%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.42%3B0%27%20dur%3D%273.1s%27%20begin%3D%270.3s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27509%27%20cy%3D%2743%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.72%3B0%27%20dur%3D%272.7s%27%20begin%3D%271.4s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27247%27%20cy%3D%27126%27%20r%3D%271%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.42%3B0%27%20dur%3D%272.6s%27%20begin%3D%270.6s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27472%27%20cy%3D%27557%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.53%3B0%27%20dur%3D%272.5s%27%20begin%3D%273.3s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27420%27%20cy%3D%27443%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.54%3B0%27%20dur%3D%273.8s%27%20begin%3D%270.7s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27214%27%20cy%3D%27410%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.48%3B0%27%20dur%3D%273.3s%27%20begin%3D%274.0s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%27495%27%20cy%3D%27412%27%20r%3D%270.8%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.76%3B0%27%20dur%3D%272.2s%27%20begin%3D%273.7s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Ccircle%20cx%3D%2793%27%20cy%3D%27274%27%20r%3D%271.3%27%20fill%3D%27%23fff%27%20opacity%3D%270%27%3E%3Canimate%20attributeName%3D%27opacity%27%20values%3D%270%3B0.68%3B0%27%20dur%3D%274.2s%27%20begin%3D%270.0s%27%20repeatCount%3D%27indefinite%27/%3E%3C/circle%3E%3Cg%20transform%3D%27translate%28300%20306%29%20scale%28.66%29%20translate%28-300%20-306%29%27%3E%3Cg%3E%3CanimateTransform%20attributeName%3D%27transform%27%20type%3D%27scale%27%20values%3D%271%3B1.06%3B1%3B1.035%3B1%27%20keyTimes%3D%270%3B.12%3B.28%3B.42%3B1%27%20dur%3D%271.6s%27%20repeatCount%3D%27indefinite%27%20additive%3D%27sum%27/%3E%3CanimateTransform%20attributeName%3D%27transform%27%20type%3D%27translate%27%20values%3D%270%200%3B-18%20-18.5%3B0%200%3B-10.5%20-10.8%3B0%200%27%20keyTimes%3D%270%3B.12%3B.28%3B.42%3B1%27%20dur%3D%271.6s%27%20repeatCount%3D%27indefinite%27%20additive%3D%27sum%27/%3E%3Cpath%20d%3D%27M300%20455%20C190%20375%20128%20318%20128%20246%20C128%20196%20168%20158%20218%20158%20C251%20158%20280%20175%20300%20203%20C320%20175%20349%20158%20382%20158%20C432%20158%20472%20196%20472%20246%20C472%20318%20410%20375%20300%20455Z%27%20fill%3D%27%23fff%27/%3E%3C/g%3E%3C/g%3E%3C/svg%3E";

/** Segundos que puede escuchar alguien que todavía no se suscribió */
const GUEST_PREVIEW_SEC = 25;
/** Tracks destacados que se pueden escuchar sin suscribirse */
const GUEST_FREE_TRACKS = 5;

const PRODUCER_KIND_LABEL: Record<string, string> = {
  Beatpost: "Beats",
  Soundkit: "Soundkits",
  Drumkit: "Drumkits",
  Loopkit: "Loopkits",
  "Catálogo de Beats": "Catálogos",
};
const kindLabel = (k: string) => PRODUCER_KIND_LABEL[k] || k;

/** Los links "blob:" solo viven en la pestaña que los creó: guardados en la copia local quedan
 *  muertos al recargar y tapaban el MP3 real (el track quedaba mudo). Se descartan al guardar/restaurar. */
const isBlobUrl = (u?: string) => !!u && u.startsWith("blob:");
function dropDeadBlobs<T extends Project>(list: T[]): T[] {
  return list.map((p) => ({
    ...p,
    coverUrl: isBlobUrl(p.coverUrl) ? undefined : p.coverUrl,
    tracks: (p.tracks || []).map((t) => ({
      ...t,
      customAudioUrl: isBlobUrl(t.customAudioUrl) ? undefined : t.customAudioUrl,
      coverUrl: isBlobUrl(t.coverUrl) ? undefined : t.coverUrl,
    })),
    videos: (p.videos || []).map((v) => (isBlobUrl(v.url) ? { ...v, url: undefined as unknown as string } : v)),
  }));
}

const STORAGE_DROPS_KEY = "eltablero_real_drops_v1";

function GoogleCircleIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
      <path fill="none" d="M0 0h48v48H0z"/>
    </svg>
  );
}

function TrashIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function DiscIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Barra de progreso del mini reproductor: se redibuja sola con el reloj (App no) */
function MiniScrubber({ onSeek }: { onSeek: (sec: number) => void }) {
  const clock = usePlayClock();
  return (
    <div className="mini-scrubber-track">
      <div
        className="mini-scrubber-fill"
        style={{ width: `${Math.min(100, (clock.currentSec / Math.max(1, clock.durationSec)) * 100)}%` }}
      />
      <input
        type="range"
        min={0}
        max={Math.max(1, clock.durationSec)}
        step={0.2}
        value={Math.min(clock.durationSec, clock.currentSec)}
        onChange={(e) => {
          const sec = Number(e.target.value);
          playClock.set((prev) => ({ ...prev, currentSec: sec }));
          onSeek(sec);
        }}
        className="mini-scrubber-input"
        aria-label="Progreso del track"
      />
    </div>
  );
}

function MiniTime() {
  const clock = usePlayClock();
  return (
    <small className="mini-time-badge">
      {formatTime(clock.currentSec)} / {formatTime(clock.durationSec)}
    </small>
  );
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function App({ initialInviteCode }: { initialInviteCode?: string } = {}) {
  const [tab, setTab] = useState<ScreenTab>("inicio");
  const [meProfile, setMeProfile] = useState<ArtistProfile>(EMPTY_ME_PROFILE);
  const [projects, setProjects] = useState<Project[]>([]);
  const [communityArtists, setCommunityArtists] = useState<ArtistProfile[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [producerDrops, setProducerDrops] = useState<ProducerDropItem[]>([]);
  const [producerFilter, setProducerFilter] = useState<"Todos" | ProducerDropKind>("Todos");
  const [hydrated, setHydrated] = useState<boolean>(false);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  // Cuenta de Google nueva (o desconocida en este navegador): hasta verificar perfil/pase NO se muestra la app,
  // se queda en la portada con "Verificando tu cuenta…" (antes se veía el tablero un instante y después lo echaba)
  const [verifyingAccount, setVerifyingAccount] = useState(false);
  const isKnownAccount = (uid: string) => {
    try {
      if (localStorage.getItem(`eltablero_has_profile_${uid}`) === "1") return true;
      const snap = JSON.parse(localStorage.getItem("eltablero_fast_snapshot_v3") || "null");
      return snap?.meProfile?.id === uid;
    } catch {
      return false;
    }
  };
  /** Sesión de Google detectada: si ya la conocemos, entra al toque; si no, primero se verifica */
  const markSignedIn = (uid: string) => {
    if (isKnownAccount(uid)) setGoogleConnected(true);
    else setVerifyingAccount(true);
  };
  const [cloudReady, setCloudReady] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<"idle" | "saving" | "error">("idle");
  const [artistSort, setArtistSort] = useState<"recientes" | "populares">("recientes");
  const lastUserIdRef = useRef<string | null>(null);
  // Último toque de la persona: si ya está navegando, una carga lenta de la cuenta no la saca al Inicio
  const lastUserTapRef = useRef(0);
  useEffect(() => {
    const mark = () => {
      lastUserTapRef.current = Date.now();
    };
    window.addEventListener("pointerdown", mark, { capture: true, passive: true });
    return () => window.removeEventListener("pointerdown", mark, { capture: true });
  }, []);

  // Subidas en curso: avisar antes de recargar/cerrar (si no, se pierden los archivos que estaban subiendo)
  const [pendingUploads, setPendingUploads] = useState(0);
  useEffect(() => {
    const off = onPendingUploadsChange(setPendingUploads);
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingUploadsCount() > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      off();
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  // Registro automático de errores (se ven en /admin/errores)
  useEffect(() => {
    installErrorLogging();
  }, []);

  // Service worker: la app guardada en el teléfono abre al toque y se actualiza por detrás (public/sw.js)
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator) || (location.protocol !== "https:" && location.hostname !== "localhost")) return;
    const reg = () => void navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") reg();
    else window.addEventListener("load", reg, { once: true });
  }, []);
  const syncedSigRef = useRef<Record<string, string>>({});

  // Sistema de invitaciones exclusivas de board. (3 códigos cada 2 semanas)
  const [inviteFriendsModalOpen, setInviteFriendsModalOpen] = useState(false);
  const [welcomeInvite, setWelcomeInvite] = useState<{
    code: string;
    creatorHandle?: string;
    creatorName?: string;
  } | null>(null);

  // Modo oscuro / Modo claro global para todas las pantallas
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [inviteLinkError, setInviteLinkError] = useState<string>("");

  useEffect(() => {
    try {
      const savedTheme = (localStorage.getItem("el-tablero-theme") as "dark" | "light") || "dark";
      setTheme(savedTheme);
      document.documentElement.setAttribute("data-theme", savedTheme);
    } catch {
      document.documentElement.setAttribute("data-theme", "dark");
    }
  }, []);

  // Detección automática de enlaces de invitación (/invite/:code o ?invite=:code) + purga Jaime Martinez
  useEffect(() => {
    // limpieza única: copias de WAV que versiones viejas dejaban en el disco del navegador
    setTimeout(() => void purgeOldAudioCopies(), 8000);

    let code = initialInviteCode;
    if (!code && typeof window !== "undefined") {
      const match = window.location.pathname.match(/\/invite\/([^\/?#]+)/i);
      if (match && match[1]) {
        code = match[1];
      } else {
        // ?invite= en /project/... es un link de compartir proyecto, no un pase de suscripción
        const q = window.location.pathname.startsWith("/project/")
          ? null
          : new URLSearchParams(window.location.search).get("invite");
        if (q) code = q;
      }
    }

    if (code) {
      const clean = code.trim().toLowerCase();
      setPendingInviteCode(clean);
      void validateInviteCode(clean).then((res) => {
        if (res.valid) {
          setWelcomeInvite({
            code: clean,
            creatorHandle: res.creatorHandle,
            creatorName: res.creatorName,
          });
        } else {
          setInviteLinkError(res.error || "Ese link de invitación no es válido o ya fue usado.");
        }
      });
    }
  }, [initialInviteCode]);

  const toggleTheme = () => {
    sfx.tap();
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("el-tablero-theme", next);
    } catch {
      // ignore
    }
  };

  // Mini reproductor slider de progreso en tiempo real (sincronizado con el motor sfx)
  // (vive en playClock: actualizarlo no redibuja App, solo <MiniScrubber/> y <MiniTime/>)
  const setMiniPlayback = playClock.set;

  // Estado del reproductor persistente + pantalla completa (con funciones completas de Spotify)
  const [currentTrack, setCurrentTrack] = useState<Track>(STANDBY_TRACK);
  const [currentProject, setCurrentProject] = useState<Project>(STANDBY_PROJECT);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playerExpanded, setPlayerExpanded] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.85);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("off");
  const [likedTrackIds, setLikedTrackIds] = useState<string[]>([]);
  const likesLoadedRef = useRef(false);
  const [userQueue, setUserQueue] = useState<QueueEntry[]>([]);
  // Fila según DÓNDE le diste play (ej. "Lo último subido" de Inicio): sigue con lo que aparecía ahí.
  // Se borra si das play desde otro lado (un proyecto, la biblioteca…).
  const [playContext, setPlayContext] = useState<{ label: string; items: QueueEntry[] } | null>(null);
  const keepContextRef = useRef(false);
  const playFromContext = (ctx: { label: string; items: QueueEntry[] }, entry: QueueEntry, openFull = false) => {
    setPlayContext(ctx);
    keepContextRef.current = true;
    playTrack(entry.track, entry.project, openFull);
  };
  /** Siguiente/anterior dentro de la fila de contexto (null si el track actual no está ahí) */
  const contextStep = (dir: 1 | -1, wrap: boolean): QueueEntry | null | "end" => {
    if (!playContext) return null;
    const items = playContext.items;
    const idx = items.findIndex((e) => e.track.id === currentTrack.id);
    if (idx < 0) return null;
    if (shuffle && items.length > 1) {
      const others = items.filter((_, i) => i !== idx);
      return others[Math.floor(Math.random() * others.length)];
    }
    const n = idx + dir;
    if (n >= 0 && n < items.length) return items[n];
    if (!wrap) return "end";
    return items[(n + items.length) % items.length];
  };
  const [customAudioMap, setCustomAudioMap] = useState<Record<string, string>>({});

  const onTrackEndedRef = useRef<() => void>(() => {});
  // Control remoto: si este dispositivo controla a otro, las acciones se mandan por el canal en vivo
  const remoteCtlRef = useRef<{
    controlling: boolean;
    send: (cmd: RemoteCommand) => void;
    claim: () => void;
    /** El que suena es una tele (no tiene sesión: hay que mandarle los links de audio) */
    activeIsTv: boolean;
  }>({ controlling: false, send: () => {}, claim: () => {}, activeIsTv: false });
  const guestPreviewEndRef = useRef<() => void>(() => {});
  const miniPlayerTouchRef = useRef<{ startY: number; startX: number } | null>(null);

  useEffect(() => {
    if (remoteCtlRef.current.controlling) return; // lo muestra el otro dispositivo
    if (!isPlaying) {
      const st = sfx.getPlaybackState();
      setMiniPlayback((prev) => {
        const nextDur = st.durationSec || currentTrack.durationSec || 174;
        if (Math.abs(prev.currentSec - st.currentSec) < 0.1 && prev.durationSec === nextDur) {
          return prev;
        }
        return { currentSec: st.currentSec, durationSec: nextDur };
      });
      return;
    }
    const id = window.setInterval(() => {
      if (remoteCtlRef.current.controlling) return; // el progreso lo manda el otro dispositivo
      const st = sfx.getPlaybackState();
      setMiniPlayback((prev) => {
        const nextDur = st.durationSec || currentTrack.durationSec || 174;
        if (Math.abs(prev.currentSec - st.currentSec) < 0.25 && prev.durationSec === nextDur) {
          return prev;
        }
        return {
          currentSec: st.currentSec,
          durationSec: nextDur,
        };
      });
      if (st.ended && isPlaying) {
        onTrackEndedRef.current();
      }
      // Sin suscripción: preview de 25 segundos
      if (isGuestRef.current && st.currentSec >= GUEST_PREVIEW_SEC) {
        guestPreviewEndRef.current();
      }
    }, 250);
    return () => clearInterval(id);
  }, [currentTrack.durationSec, isPlaying]);


  // Vista 3D en Mis Proyectos: Vinilos 3D en arco fijo
  const [libraryViewMode, setLibraryViewMode] = useState<"list" | "manifold" | "disc-row">("list");
  const [insideCubeOpen, setInsideCubeOpen] = useState<boolean>(false);

  // Modales: Editar Track, Editar Proyecto, Editar Perfil y Login/Register con Google
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const coverCrop = useCoverCrop(); // recorte cuadrado al cambiar la portada
  const [editProfileOpen, setEditProfileOpen] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [profileSettingsOpen, setProfileSettingsOpen] = useState<boolean>(false);
  const [profileAddMenuOpen, setProfileAddMenuOpen] = useState<boolean>(false);
  const [libraryAddMenuOpen, setLibraryAddMenuOpen] = useState<boolean>(false);
  // Explorar sin suscribirse: Inicio con el tablero borroneado, 5 tracks y previews de 25 s
  const [guestMode, setGuestMode] = useState<boolean>(false);
  const [guestCta, setGuestCta] = useState<string | null>(null);
  const [guestArtist, setGuestArtist] = useState<ArtistProfile | null>(null);
  const [landingAutoSubscribe, setLandingAutoSubscribe] = useState<boolean>(false);
  const isGuestRef = useRef(false);
  // Me gusta: se guardan por cuenta en este dispositivo
  useEffect(() => {
    const key = `eltablero_likes_${meProfile.id || "anon"}`;
    likesLoadedRef.current = false;
    try {
      const raw = localStorage.getItem(key);
      setLikedTrackIds(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setLikedTrackIds([]);
    }
    likesLoadedRef.current = true;
  }, [meProfile.id]);
  useEffect(() => {
    if (!likesLoadedRef.current) return;
    try {
      localStorage.setItem(`eltablero_likes_${meProfile.id || "anon"}`, JSON.stringify(likedTrackIds));
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [likedTrackIds]);

  // Modo reproductor: solo Biblioteca + reproductor (sin la parte de red social)
  const [playerOnlyMode, setPlayerOnlyMode] = useState<boolean>(false);
  useEffect(() => {
    try {
      setPlayerOnlyMode(localStorage.getItem("eltablero_player_mode") === "1");
    } catch {}
  }, []);
  // Seguidores / amigos: listas por usuario (cache) y hoja con la lista abierta
  const [socialByUser, setSocialByUser] = useState<Record<string, SocialLists>>({});
  const [importOpen, setImportOpen] = useState(false);
  /** Carpetas de la Biblioteca (null = todavía sin migración / sin cargar) */
  const [projectFolders, setProjectFolders] = useState<ProjectFolder[] | null>(null);
  /** En qué carpeta tengo cada proyecto de mi Biblioteca (propios, compartidos, guardados) */
  const [folderOf, setFolderOf] = useState<Record<string, string>>({});
  const [importRemote, setImportRemote] = useState(false);

  const [socialSheet, setSocialSheet] = useState<{
    title: string;
    people: { userId: string; handle: string; name: string; avatarUrl?: string }[];
    /** Solicitudes de amistad: `people` = recibidas (Aceptar/Rechazar), `sent` = enviadas (Cancelar) */
    mode?: "requests";
    sent?: { userId: string; handle: string; name: string; avatarUrl?: string }[];
  } | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  // Perfil de otro artista (página encima de la pantalla actual)
  const [viewingArtist, setViewingArtist] = useState<ArtistProfile | null>(null);
  // Portada en grande (lightbox)
  const [coverLightbox, setCoverLightbox] = useState<{ url?: string; title: string; c1?: string; c2?: string } | null>(null);
  // Toast "Movido a …" con partículas
  const [moveToast, setMoveToast] = useState<{ key: number; title: string; coverUrl?: string; c1?: string; c2?: string } | null>(null);
  // Hoja "Mover a otro proyecto" (menú de los 3 puntitos del track)
  const [moveTrackSheet, setMoveTrackSheet] = useState<{ track: Track; sourceProjectId: string } | null>(null);
  const [googleConnected, setGoogleConnected] = useState<boolean>(false);

  // Landing Page con micro vinilos y referral invite (estilo HeySpace)
  const [showLanding, setShowLanding] = useState<boolean>(false);
  // Cuenta nueva con pase ya gastado: falta la pantalla de credenciales (nombre, @usuario, artista/oyente)
  const [onboarding, setOnboarding] = useState<{
    user: any;
    inviteMode: "ok" | "legacy";
    pendingInvite: string | null;
  } | null>(null);

  // Proyectos guardados en la biblioteca ("Guardados") para oyentes y artistas
  const [savedProjectIds, setSavedProjectIds] = useState<string[]>([]);
  const [librarySubTab, setLibrarySubTab] = useState<"proyectos" | "guardados">("proyectos");
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null);
  const [uploadingTrackProjectId, setUploadingTrackProjectId] = useState<string | null>(null);
  // Invitaciones a proyectos privados ("listen" = Solo escuchar, "edit" = Permitir editar el proyecto)
  const [projectInvites, setProjectInvites] = useState<Record<string, ProjectInviteRole>>({});
  // Permisos por TRACK (links de compartir un solo track): trackId → "listen" | "edit"
  const [trackInvites, setTrackInvites] = useState<Record<string, ProjectInviteRole>>({});
  // Modal "Compartir track"
  const [invitingTrack, setInvitingTrack] = useState<{ projectId: string; track: Track } | null>(null);
  const [invitingProjectId, setInvitingProjectId] = useState<string | null>(null);
  // Grabador "Grabarme" (cámara + fragmento del tema → video para historias)
  const [recordingTrack, setRecordingTrack] = useState<{ track: Track; coverUrl?: string | null } | null>(null);
  // Estados de la vista móvil estilo [untitled] adentro del proyecto
  const [projectSearchOpen, setProjectSearchOpen] = useState<boolean>(false);
  const [projectSearchQuery, setProjectSearchQuery] = useState<string>("");
  const [projectMenuOpen, setProjectMenuOpen] = useState<boolean>(false);
  const [mobileTrackMenuId, setMobileTrackMenuId] = useState<string | null>(null);
  // ¿El menú de los 3 puntitos se abre para arriba? Se decide midiendo el lugar que queda abajo
  // (hasta el mini reproductor), así nunca queda tapado ni estira la página
  const [mobileTrackMenuUp, setMobileTrackMenuUp] = useState(false);
  useLayoutEffect(() => {
    if (!mobileTrackMenuId) return;
    const menu = document.querySelector<HTMLElement>(".untitled-track-inline-menu");
    const row = menu?.parentElement;
    if (!menu || !row) return;
    const r = row.getBoundingClientRect();
    const h = menu.offsetHeight + 12;
    const dock = document.querySelector<HTMLElement>(".ios-mini-player-dock");
    const bottomLimit = Math.min(window.innerHeight, dock ? dock.getBoundingClientRect().top : window.innerHeight) - 8;
    const spaceBelow = bottomLimit - r.bottom;
    const spaceAbove = r.top - 70; // la barra de arriba
    const up = spaceBelow < h && spaceAbove > spaceBelow;
    setMobileTrackMenuUp((prev) => (prev === up ? prev : up));
  }, [mobileTrackMenuId]);
  // El menú de los 3 puntitos flota arriba de los tracks: tocar afuera lo cierra
  useEffect(() => {
    if (!mobileTrackMenuId) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest?.(".untitled-track-inline-menu, .untitled-mobile-track-actions")) return;
      setMobileTrackMenuId(null);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [mobileTrackMenuId]);

  // Edición rápida / inline del título del proyecto directamente desde la vista del proyecto
  const [editingTitleProjectId, setEditingTitleProjectId] = useState<string | null>(null);
  const [inlineTitleValue, setInlineTitleValue] = useState<string>("");

  const handleSaveInlineTitle = (projectId: string, newTitle: string) => {
    const clean = newTitle.trim();
    if (clean) {
      updateProjectMeta(projectId, { title: clean });
      sfx.drop();
    }
    setEditingTitleProjectId(null);
  };

  const formatProjectTotalDuration = (tracksList: Track[]): string => {
    const totalSec = tracksList.reduce((acc, tr) => {
      if (typeof tr.durationSec === "number" && tr.durationSec > 0) {
        return acc + tr.durationSec;
      }
      const parts = (tr.duration || "0:00").split(":").map((n) => parseInt(n, 10) || 0);
      if (parts.length === 2) return acc + parts[0] * 60 + parts[1];
      return acc + 150;
    }, 0);
    const mins = Math.floor(totalSec / 60);
    const secs = Math.round(totalSec % 60);
    return `${mins}m ${String(secs).padStart(2, "0")}s`;
  };

  // ==================== TRACK FORCEFIELD DRAG & TRANSFER ====================
  const [draggedTrack, setDraggedTrack] = useState<{
    track: Track;
    sourceProjectId: string;
    sourceIndex: number;
  } | null>(null);
  const [dragPointer, setDragPointer] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dropTargetTrackIndex, setDropTargetTrackIndex] = useState<number | null>(null);
  const [dropTargetProjectId, setDropTargetProjectId] = useState<string | null>(null);
  const [transferAnimation, setTransferAnimation] = useState<{
    track: Track;
    targetProjectId: string;
    active: boolean;
  } | null>(null);
  const dragEndedRecentlyRef = useRef<boolean>(false);

  const startDraggingTrack = (
    e: React.PointerEvent,
    track: Track,
    index: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    sfx.open();

    const startX = e.clientX;
    const startY = e.clientY;

    setDraggedTrack({
      track,
      sourceProjectId: activeProject?.id || "",
      sourceIndex: index,
    });
    setDragPointer({ x: startX, y: startY });
    setDropTargetTrackIndex(index);
    setDropTargetProjectId(null);
  };

  const handleReorderTracks = (
    projectId: string,
    fromIndex: number,
    toIndex: number
  ) => {
    if (fromIndex === toIndex) return;
    sfx.drop();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const copy = [...p.tracks];
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, moved);
        const updated = { ...p, tracks: copy };
        if (currentProject.id === p.id) setCurrentProject(updated);
        return updated;
      })
    );
  };

  const handleTransferTrackToProject = (
    sourceProjectId: string,
    trackId: string,
    targetProjectId: string
  ) => {
    const source = projects.find((p) => p.id === sourceProjectId);
    const target = projects.find((p) => p.id === targetProjectId);
    if (!source || !target || source.id === target.id) return;

    const trackToMove = source.tracks.find((t) => t.id === trackId);
    if (!trackToMove) return;

    // Feedback auditivo: tick y drop
    sfx.tick();
    setTimeout(() => sfx.drop(), 120);

    // Activar animación visual: entra por la derecha y salta tick popeando
    setTransferAnimation({
      track: trackToMove,
      targetProjectId: target.id,
      active: true,
    });

    setTimeout(() => {
      setTransferAnimation((curr) =>
        curr?.targetProjectId === target.id ? null : curr
      );
    }, 2400);

    // Mover track en el estado
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id === source.id) {
          const updated = {
            ...p,
            tracks: p.tracks.filter((t) => t.id !== trackId),
          };
          if (currentProject.id === p.id) setCurrentProject(updated);
          return updated;
        }
        if (p.id === target.id) {
          const updated = {
            ...p,
            // La portada del track pasa a ser la del proyecto destino
            tracks: [...p.tracks, { ...trackToMove, coverUrl: target.coverUrl }],
          };
          if (currentProject.id === p.id) setCurrentProject(updated);
          return updated;
        }
        return p;
      })
    );
  };

  /** Mover un track a otro proyecto + aviso "Movido a …" (lo usan la hoja de los 3 puntitos y el arrastre) */
  const moveTrackTo = (sourceProjectId: string, trackId: string, targetProjectId: string) => {
    const target = projects.find((p) => p.id === targetProjectId);
    if (!target) return;
    handleTransferTrackToProject(sourceProjectId, trackId, targetProjectId);
    const key = Date.now();
    setMoveToast({ key, title: target.title, coverUrl: target.coverUrl, c1: target.c1, c2: target.c2 });
    window.setTimeout(() => setMoveToast((cur) => (cur?.key === key ? null : cur)), 2800);
  };

  // Último punto del puntero mientras se arrastra un track (para el auto-scroll en los bordes)
  const dragLastPtRef = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!draggedTrack) {
      dragLastPtRef.current = null;
      return;
    }
    // AUTO-SCROLL: arrastrando cerca del borde de abajo/arriba, la lista se desplaza sola
    // (en el trackpad no se puede hacer scroll mientras se mantiene apretado el click)
    const EDGE = 90;
    const MAX_SPEED = 22;
    const scrollableUp = (start: Element | null): HTMLElement | null => {
      let el = start as HTMLElement | null;
      while (el && el !== document.body && el !== document.documentElement) {
        const st = getComputedStyle(el);
        if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 4) return el;
        el = el.parentElement;
      }
      return null;
    };
    /** Lo que se puede scrollear debajo del puntero, mirando todas las capas (el mini reproductor tapa el borde) */
    const scrollerAt = (x: number, y: number): HTMLElement => {
      for (const yy of [y, y - 140, y + 140]) {
        if (yy < 0 || yy > window.innerHeight) continue;
        for (const el of document.elementsFromPoint(x, yy)) {
          const sc = scrollableUp(el);
          if (sc) return sc;
        }
      }
      return (document.scrollingElement as HTMLElement) || document.documentElement;
    };
    /** ¿El puntero está sobre la bandeja de "mover a otro proyecto"? Devuelve el proyecto de abajo (o "" si está en la bandeja pero no en uno) */
    const trayTargetAt = (x: number, y: number): string | null => {
      const elem = document.elementFromPoint(x, y);
      const tray = elem?.closest(".track-move-tray");
      if (!tray) return null;
      return (elem?.closest("[data-move-target-id]") as HTMLElement | null)?.dataset.moveTargetId || "";
    };
    const hitTest = (x: number, y: number) => {
      const trayHit = trayTargetAt(x, y);
      if (trayHit !== null) {
        setDropTargetProjectId(trayHit || null);
        setDropTargetTrackIndex(draggedTrack.sourceIndex);
        return;
      }
      setDropTargetProjectId(null);
      const elem = document.elementFromPoint(x, y);
      if (insideCubeOpen) {
        const rowElem = elem?.closest("[data-track-index]") as HTMLElement | null;
        const idx = rowElem ? Number(rowElem.getAttribute("data-track-index")) : NaN;
        if (!isNaN(idx)) setDropTargetTrackIndex(idx);
      } else {
        const projectElem = elem?.closest("[data-project-id]") as HTMLElement | null;
        const targetId = projectElem?.getAttribute("data-project-id") || null;
        setDropTargetProjectId(targetId && targetId !== draggedTrack.sourceProjectId ? targetId : null);
      }
    };
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const pt = dragLastPtRef.current;
      if (!pt) return;
      // Sobre la bandeja de proyectos: se desplaza de costado al acercarse a los bordes (no la lista)
      const trayEl = document.querySelector<HTMLElement>(".track-move-tray-list");
      if (trayEl) {
        const tr = trayEl.getBoundingClientRect();
        if (pt.y >= tr.top - 8 && pt.y <= tr.bottom + 8) {
          const e2 = Math.min(70, tr.width * 0.18);
          let dx = 0;
          if (pt.x > tr.right - e2) dx = Math.ceil(Math.min(1, (pt.x - (tr.right - e2)) / e2) * 14);
          else if (pt.x < tr.left + e2) dx = -Math.ceil(Math.min(1, (tr.left + e2 - pt.x) / e2) * 14);
          if (dx) {
            const before = trayEl.scrollLeft;
            trayEl.scrollLeft = before + dx;
            if (trayEl.scrollLeft !== before) hitTest(pt.x, pt.y);
          }
          return;
        }
      }
      const h = window.innerHeight;
      const sc = scrollerAt(pt.x, Math.min(h - 2, Math.max(2, pt.y)));
      // bordes de la lista visible (no de la ventana): si el puntero pasa el borde, va a toda velocidad
      const isDoc = sc === document.scrollingElement || sc === document.documentElement;
      const r = isDoc ? { top: 0, bottom: h } : sc.getBoundingClientRect();
      const top = Math.max(0, r.top);
      const bottom = Math.min(h, r.bottom);
      const edge = Math.max(36, Math.min(EDGE, (bottom - top) * 0.18)); // en listas bajitas, zona más chica
      let dy = 0;
      if (pt.y > bottom - edge) dy = Math.ceil(Math.min(1, (pt.y - (bottom - edge)) / edge) * MAX_SPEED);
      else if (pt.y < top + edge) dy = -Math.ceil(Math.min(1, (top + edge - pt.y) / edge) * MAX_SPEED);
      if (!dy) return;
      const before = sc.scrollTop;
      sc.scrollTop = before + dy;
      if (sc.scrollTop !== before) hitTest(pt.x, pt.y); // el contenido se movió abajo del puntero
    };
    raf = requestAnimationFrame(loop);

    const handleWindowPointerMove = (e: PointerEvent) => {
      const x = e.clientX;
      const y = e.clientY;
      dragLastPtRef.current = { x, y };
      setDragPointer({ x, y });

      hitTest(x, y);
    };

    const handleWindowPointerUp = () => {
      if (dropTargetProjectId && dropTargetProjectId !== draggedTrack.sourceProjectId) {
        moveTrackTo(draggedTrack.sourceProjectId, draggedTrack.track.id, dropTargetProjectId);
      } else if (insideCubeOpen && dropTargetTrackIndex !== null && dropTargetTrackIndex !== draggedTrack.sourceIndex) {
        handleReorderTracks(draggedTrack.sourceProjectId, draggedTrack.sourceIndex, dropTargetTrackIndex);
      } else {
        sfx.release();
      }

      dragEndedRecentlyRef.current = true;
      setTimeout(() => {
        dragEndedRecentlyRef.current = false;
      }, 260);

      setDraggedTrack(null);
      setDropTargetTrackIndex(null);
      setDropTargetProjectId(null);
    };

    window.addEventListener("pointermove", handleWindowPointerMove, { passive: false });
    window.addEventListener("pointerup", handleWindowPointerUp);
    window.addEventListener("pointercancel", handleWindowPointerUp);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerUp);
      window.removeEventListener("pointercancel", handleWindowPointerUp);
    };
  }, [draggedTrack, insideCubeOpen, dropTargetTrackIndex, dropTargetProjectId, projects]);

  // Bloqueo total de scroll del navegador en todas las pantallas excepto "inicio"
  // (evita que la pantalla se desplace o rebote al interactuar en web y celular)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const isAppTabLocked = tab !== "inicio";
    document.documentElement.classList.toggle("app-no-scroll", isAppTabLocked);
    document.body.classList.toggle("app-no-scroll", isAppTabLocked);
    document.body.classList.toggle("mobile-vinyl-wheel-locked", isAppTabLocked);
    return () => {
      document.documentElement.classList.remove("app-no-scroll");
      document.body.classList.remove("app-no-scroll");
      document.body.classList.remove("mobile-vinyl-wheel-locked");
    };
  }, [tab]);

  const readStoredProjectInvites = (): Record<string, ProjectInviteRole> => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("eltablero_project_invites_v1");
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  };

  // Limpiar tokens de OAuth (#access_token=...) y sincronizar URLs limpias (/library, /profile, /upload, /project/:id?invite=...)
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (window.location.hash.includes("access_token") || window.location.hash.includes("error")) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }

    const storedInvites = readStoredProjectInvites();
    const path = window.location.pathname;
    if (path === "/landing") {
      setShowLanding(true);
    } else if (path === "/library" || path === "/guardados") {
      setTab("biblioteca");
      if (path === "/guardados") setLibrarySubTab("guardados");
    } else if (path === "/upload" || path === "/subir") {
      setTab("subir");
    } else if (path === "/profile" || path === "/perfil") {
      setTab("perfil");
    } else if (path === "/create" || path === "/crear-proyecto") {
      setTab("crear-proyecto");
    } else if (path.startsWith("/project/")) {
      const pId = decodeURIComponent(path.replace("/project/", "")).trim();
      if (pId) {
        const inviteParam = new URLSearchParams(window.location.search).get("invite");
        // Links nuevos (token aleatorio del servidor): se canjean al iniciar sesión o se escuchan sin login
        if (inviteParam && !isLegacyInviteToken(inviteParam)) {
          try {
            sessionStorage.setItem("eltablero_pending_share", inviteParam);
          } catch {}
        }
        const verifiedRole = isLegacyInviteToken(inviteParam) ? verifyProjectInviteToken(pId, inviteParam) : null;
        if (verifiedRole) {
          storedInvites[pId] = verifiedRole;
          try {
            localStorage.setItem("eltablero_project_invites_v1", JSON.stringify(storedInvites));
          } catch {}
        }
        setSelectedProjectId(pId);
        setLibrarySubTab("proyectos");
        setTab("biblioteca");
        setInsideCubeOpen(true);
      }
    }
    setProjectInvites(storedInvites);

    const onPop = () => {
      const cur = window.location.pathname;
      if (cur === "/landing") setShowLanding(true);
      else if (cur === "/library") {
        setShowLanding(false);
        setTab("biblioteca");
      } else if (cur === "/upload") {
        setShowLanding(false);
        setTab("subir");
      } else if (cur === "/profile") {
        setShowLanding(false);
        setTab("perfil");
      } else if (cur === "/create") {
        setShowLanding(false);
        setTab("crear-proyecto");
      } else if (cur.startsWith("/@")) {
        // perfiles: los maneja su propio listener, no cambiar de pestaña
      } else if (cur.startsWith("/project/")) {
        setShowLanding(false);
        setTab("biblioteca");
      } else {
        setShowLanding(false);
        setTab("inicio");
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Hidratar proyectos guardados
  useEffect(() => {
    try {
      const raw = localStorage.getItem("eltablero_saved_project_ids");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedProjectIds(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("eltablero_saved_project_ids", JSON.stringify(savedProjectIds));
    } catch {}
  }, [savedProjectIds]);

  const toggleSaveProject = (projectId: string) => {
    if (projectId === LIKED_PROJECT_ID) return;
    sfx.tap();
    setSavedProjectIds((prev) => {
      const exists = prev.includes(projectId);
      const next = exists ? prev.filter((id) => id !== projectId) : [...prev, projectId];
      if (googleConnected && meProfile.id) {
        toggleSavedProjectInSupabase(meProfile.id, projectId, !exists);
      }
      return next;
    });
  };

  const handleUpdateProjectCover = (projectId: string, newCoverUrl: string) => {
    updateProjectMeta(projectId, { coverUrl: newCoverUrl });
    sfx.drop();
  };

  // Abre el modal estilo [untitled] de "Invitación al EP / Proyecto" (sin hacer público el proyecto privado)
  const handleCopyProjectLink = (projectId: string) => {
    if (projectId === LIKED_PROJECT_ID) return;
    sfx.open();
    setInvitingProjectId(projectId);
  };

  // Hidratar solo preferencias locales (las novedades de productores). Proyectos y perfil viven en la nube.
  // Hidratación instantánea (0ms Stale-While-Revalidate) desde localStorage + IndexedDB al apretar F5
  useEffect(() => {
    try {
      const savedDrops = localStorage.getItem(STORAGE_DROPS_KEY);
      if (savedDrops) {
        const parsedDrops = JSON.parse(savedDrops) as ProducerDropItem[];
        if (Array.isArray(parsedDrops)) setProducerDrops(parsedDrops);
      }

      // Migración a Cloudflare R2: las copias viejas tenían links de Supabase; se descartan
      try {
        localStorage.removeItem("eltablero_fast_snapshot_v2");
      } catch {}
      const rawSnap = localStorage.getItem("eltablero_fast_snapshot_v3");
      if (rawSnap) {
        const snap = JSON.parse(rawSnap);
        if (snap?.meProfile?.id) {
          setMeProfile(snap.meProfile);
          setGoogleConnected(true);
        }
        if (Array.isArray(snap?.communityArtists) && snap.communityArtists.length > 0) {
          setCommunityArtists(snap.communityArtists);
        }
        if (Array.isArray(snap?.projects) && snap.projects.length > 0) {
          setProjects(dropDeadBlobs(snap.projects as Project[]));
          const first = snap.projects[0];
          if (first) {
            setSelectedProjectId((prev) => prev || first.id);
          }
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setHydrated(true);
    }

    // Restaurar desde IndexedDB local (~3ms) cualquier portada/canvas pesado sin esperar a la red
    void fastCacheGet<Project[]>("eltablero_full_projects_v3").then((rawCached) => {
      const cachedProjs = Array.isArray(rawCached) ? dropDeadBlobs(rawCached) : rawCached;
      if (Array.isArray(cachedProjs) && cachedProjs.length > 0) {
        const cachedMap = new Map(cachedProjs.map((cp) => [cp.id, cp]));
        setProjects((prev) => {
          if (prev.length === 0) return cachedProjs;
          return prev.map((p) => {
            const full = cachedMap.get(p.id);
            if (!full) return p;
            return {
              ...p,
              coverUrl: p.coverUrl || full.coverUrl,
              tracks: p.tracks.map((t) => {
                const ft = full.tracks.find((x) => x.id === t.id);
                return ft
                  ? {
                      ...t,
                      customAudioUrl: t.customAudioUrl || ft.customAudioUrl,
                      coverUrl: t.coverUrl || ft.coverUrl,
                    }
                  : t;
              }),
              videos:
                p.videos.some((v) => Boolean(v.url))
                  ? p.videos.map((v) => {
                      const fv = full.videos.find((x) => x.id === v.id);
                      return { ...v, url: v.url || fv?.url };
                    })
                  : full.videos,
            };
          });
        });
        setSelectedProjectId((prev) => prev || cachedProjs[0].id);
      }
    });
  }, []);

  // Guardar snapshot ultra-liviano en localStorage + copia completa en IndexedDB para F5 instantáneo
  useEffect(() => {
    if (!hydrated || !googleConnected || !meProfile.id) return;
    try {
      const stripHeavy = (u?: string) => (u && (u.length > 90000 || isBlobUrl(u)) ? undefined : u);
      const lightProjects = projects.map((p) => ({
        ...p,
        coverUrl: stripHeavy(p.coverUrl),
        tracks: p.tracks.map((t) => ({
          ...t,
          customAudioUrl: stripHeavy(t.customAudioUrl),
          coverUrl: stripHeavy(t.coverUrl),
        })),
        videos: p.videos.map((v) => ({
          ...v,
          url: stripHeavy(v.url),
        })),
      }));
      localStorage.setItem(
        "eltablero_fast_snapshot_v3",
        JSON.stringify({
          meProfile: { ...meProfile, avatarUrl: stripHeavy(meProfile.avatarUrl) },
          projects: lightProjects,
          communityArtists: communityArtists.slice(0, 30).map((a) => ({
            ...a,
            avatarUrl: stripHeavy(a.avatarUrl),
          })),
        })
      );
    } catch {
      // ignore quota errors
    }
    void fastCacheSet("eltablero_full_projects_v3", dropDeadBlobs(projects));
  }, [projects, meProfile, communityArtists, hydrated, googleConnected]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_DROPS_KEY, JSON.stringify(producerDrops));
    } catch {
      // ignore
    }
  }, [producerDrops, hydrated]);

  // Restauración de reproducción ininterrumpida tras F5 / recarga
  const playbackRestoredRef = useRef<boolean>(false);
  useEffect(() => {
    if (playbackRestoredRef.current) return;
    try {
      const rawPlayback = localStorage.getItem("eltablero_playback_v1");
      if (!rawPlayback) return;
      const pb = JSON.parse(rawPlayback);
      if (!pb?.trackId) return;
      const allAvailable = [...projects, ...DEMO_PROJECTS];
      const p =
        allAvailable.find((x) => x.id === pb.projectId) ||
        allAvailable.find((x) => x.tracks.some((t) => t.id === pb.trackId));
      if (!p) return;
      const t = p.tracks.find((x) => x.id === pb.trackId);
      if (!t) return;
      playbackRestoredRef.current = true;
      setCurrentProject(p);
      setCurrentTrack(t);
      if (typeof pb.currentSec === "number" && pb.currentSec > 0) {
        sfx.setTrackDuration(t.durationSec || 174);
        sfx.seekGroove(pb.currentSec);
      }
    } catch {}
  }, [projects]);

  // Guardado periódico y en beforeunload para persistir segundos y track en F5
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saveCurrentPlayback = () => {
      if (!currentTrack || currentTrack.id === "standby-track") return;
      const prog = sfx.getGrooveProgress();
      try {
        localStorage.setItem(
          "eltablero_playback_v1",
          JSON.stringify({
            trackId: currentTrack.id,
            projectId: currentProject?.id || "",
            currentSec: prog.currentSec || 0,
            wasPlaying: isPlaying,
          })
        );
      } catch {}
    };

    window.addEventListener("beforeunload", saveCurrentPlayback);
    const interval = setInterval(saveCurrentPlayback, 2000);
    return () => {
      window.removeEventListener("beforeunload", saveCurrentPlayback);
      clearInterval(interval);
    };
  }, [currentTrack, currentProject, isPlaying]);

  // Carga (o crea) el perfil de la cuenta + todos los proyectos en PARALELO (Stale-While-Revalidate)
  // Al arrancar, la sesión llega por dos lados casi a la vez (getSession y el aviso de Supabase):
  // sin esto se pedía TODO dos veces (perfil, proyectos, artistas, guardados, carpetas…).
  const applySessionInflight = useRef<Record<string, Promise<void> | undefined>>({});
  const applySession = (u: any, mounted: () => boolean, fresh: boolean): Promise<void> => {
    if (!u?.id) return Promise.resolve();
    const running = applySessionInflight.current[u.id];
    if (running) return running;
    const job = applySessionNow(u, mounted, fresh).finally(() => {
      delete applySessionInflight.current[u.id];
    });
    applySessionInflight.current[u.id] = job;
    return job;
  };
  const applySessionNow = async (u: any, mounted: () => boolean, fresh: boolean) => {
    if (!u || !mounted()) return;
    const startedAt = Date.now();
    // La identidad la arma la persona en el registro: no se importa nombre, handle ni foto de Google

    // Rol guardado en este dispositivo por versiones viejas (antes no se guardaba en la base)
    let legacyRole: "artista" | "oyente" | null = null;
    try {
      legacyRole = (localStorage.getItem(`eltablero_role_${u.id}`) as "artista" | "oyente" | null) || null;
      localStorage.removeItem("eltablero_pending_role");
    } catch {}

    try {
      // 1 sola ronda de red: pedimos perfil, proyectos, artistas y guardados TODOS EN PARALELO
      // El perfil se pide con reintentos: si falla la red NO hay que tratarlo como cuenta nueva
      // (antes eso terminaba en signOut y te pedía loguear de nuevo)
      const fetchProfile = async () => {
        for (let i = 0; i < 3; i++) {
          const r = await supabase.from("profiles").select("*").eq("id", u.id).maybeSingle();
          if (!r.error) return r;
          await new Promise((res) => setTimeout(res, 700 * (i + 1)));
        }
        return null;
      };
      const [profileRes, allProjs, profiles, savedIds] = await Promise.all([
        fetchProfile(),
        fetchUserProjectsFromSupabase(),
        fetchCommunityProfilesFromSupabase(),
        fetchSavedProjectIdsFromSupabase(u.id),
      ]);

      if (!profileRes) {
        // Sin red / Supabase lento: la sesión sigue, se reintenta en unos segundos
        if (mounted()) {
          markSignedIn(u.id);
          setTimeout(() => {
            if (mounted() && lastUserIdRef.current === u.id) void applySession(u, mounted, fresh);
          }, 5000);
        }
        return;
      }
      const existing = profileRes.data;
      let base: ArtistProfile;
      if (existing) {
        base = {
          ...EMPTY_ME_PROFILE,
          id: u.id,
          email: u.email,
          name: existing.name || "",
          handle: existing.handle?.startsWith("@") ? existing.handle : `@${existing.handle}`,
          role: existing.role || EMPTY_ME_PROFILE.role,
          zone: existing.zone || "",
          crew: existing.crew || "",
          bio: existing.bio || "",
          color: existing.color || EMPTY_ME_PROFILE.color,
          avatarUrl: existing.avatar_url || undefined,
          stickers: existing.stickers || [],
          createdAt: existing.created_at,
          accountType: existing.account_type === "oyente" ? "oyente" : "artista",
        };
        // Cuentas viejas que eligieron "oyente" solo en este dispositivo: se sube a la base (una vez)
        if (legacyRole === "oyente" && existing.account_type !== "oyente") {
          base.accountType = "oyente";
          void supabase.from("profiles").update({ account_type: "oyente" }).eq("id", u.id).then(() => {});
        }
      } else {
        // Cuenta nueva: antes de crear el perfil hay que gastar un pase de invitación (lo valida el servidor)
        const pendingInvite = getPendingInviteCode();
        const allowed = await canCreateProfile(); // null = servidor sin la migración de pases
        let inviteMode: "ok" | "legacy" = allowed === null ? "legacy" : "ok";
        if (allowed === false) {
          const consumed = pendingInvite
            ? await consumeInviteCode(pendingInvite, u.id, "")
            : "invalid";
          if (consumed === "invalid") {
            try {
              localStorage.setItem(
                "eltablero_auth_error",
                pendingInvite
                  ? "Ese pase no es válido o ya fue usado. Pedile uno nuevo a quien te invitó a suscribirte."
                  : "El tablero. es por suscripción con invitación: necesitás un pase para suscribirte. Tocá Suscribirme e ingresá tu pase."
              );
              localStorage.removeItem("board_pending_invite_code");
            } catch {}
            // la cuenta de Google que se creó al entrar no queda colgada: se borra (si no tenía pase)
            await supabase.rpc("discard_unverified_account").then(() => {}, () => {});
            await supabase.auth.signOut({ scope: "local" });
            setVerifyingAccount(false);
            // la portada nunca se cerró: se le avisa para que muestre el motivo ya
            window.dispatchEvent(new Event("eltablero-auth-error"));
            return;
          }
          inviteMode = consumed;
        }

        // El perfil NO se crea solo: primero la pantalla de credenciales (nombre, @usuario, artista/oyente)
        if (!mounted()) return;
        setOnboarding({
          user: u,
          inviteMode,
          pendingInvite,
        });
        setVerifyingAccount(false);
        setGoogleConnected(true);
        setShowLanding(false);
        return;
      }
      if (existing) {
        void getOrGenerateUserInvites(u.id, base.handle, base.name);
      }
      setWelcomeInvite(null);
      try {
        localStorage.setItem(`eltablero_role_${u.id}`, base.accountType || "artista");
      } catch {}
      if (!mounted()) return;
      try {
        localStorage.setItem(`eltablero_has_profile_${u.id}`, "1");
      } catch {}
      setVerifyingAccount(false);
      setMeProfile(base);
      setGoogleConnected(true);
      void Promise.all([fetchProjectFolders(u.id), fetchFolderItems(u.id)]).then(([f, items]) => {
        if (!mounted()) return;
        setProjectFolders(f && items ? f : null);
        setFolderOf(items || {});
      });
      // Con conexión lenta esto puede terminar varios segundos después: si mientras tanto la persona
      // tocó algo (ej. abrió un proyecto), no se la manda al Inicio
      if (fresh && lastUserTapRef.current < startedAt) {
        setShowLanding(false);
        if (typeof window !== "undefined" && window.location.pathname.startsWith("/project/")) {
          setTab("biblioteca");
          setInsideCubeOpen(true);
        } else {
          setTab("inicio");
        }
      }

      // si el servidor falló justo ahora, no se pisa la lista buena (de la memoria rápida) con una vacía
      if (profiles.length) setCommunityArtists(profiles);
      if (savedIds.length) setSavedProjectIds((prev) => Array.from(new Set([...prev, ...savedIds])));
      // Link de compartir pendiente (proyecto o track): la cuenta queda como miembro y se recargan los proyectos
      let projsForSession = allProjs;
      let pendingShare: string | null = null;
      try {
        pendingShare = sessionStorage.getItem("eltablero_pending_share");
      } catch {}
      if (pendingShare) {
        const redeemed = await redeemProjectShareToken(pendingShare);
        try {
          sessionStorage.removeItem("eltablero_pending_share");
        } catch {}
        if (redeemed && redeemed !== "missing") {
          projsForSession = (await fetchUserProjectsFromSupabase()) || allProjs;
          setSelectedProjectId(redeemed.projectId);
          setInsideCubeOpen(true);
        }
      }
      const memberships = await fetchMyShareMemberships(u.id);
      if (memberships) {
        setProjectInvites((prev) => ({ ...prev, ...memberships.projects }));
        setTrackInvites(memberships.tracks);
      }

      if (projsForSession) {
        const allProjs = projsForSession;
        const storedInvites = { ...readStoredProjectInvites(), ...(memberships?.projects || {}) };
        const sharedIds = new Set(memberships?.projectIdsWithAccess || []);
        // Privacidad estilo [untitled]: un proyecto privado SOLO lo ve su creador o quien recibió un link
        const visible = allProjs.filter(
          (p) =>
            p.artistId === u.id || p.visibility === "public" || p.visibility === "friends" || Boolean(storedInvites[p.id]) || sharedIds.has(p.id)
        );
        const sigs: Record<string, string> = {};
        visible.forEach((p) => (sigs[p.id] = JSON.stringify(p)));
        syncedSigRef.current = sigs;
        setProjects((prev) => {
          const prevMap = new Map(prev.map((x) => [x.id, x]));
          return visible.map((p) => {
            const loc = prevMap.get(p.id);
            if (!loc) return p;
            return {
              ...p,
              coverUrl: p.coverUrl || loc.coverUrl,
              videos: p.videos.some((v) => Boolean(v.url)) ? p.videos : loc.videos,
            };
          });
        });
        if (visible.length > 0) {
          const mine = visible.find((p) => p.artistId === u.id) || visible[0];
          setSelectedProjectId((prev) => prev || mine.id);
        }

        // Hidratar en segundo plano los audios desde IndexedDB / Supabase sin bloquear la UI
        void hydrateProjectsAudioInBackground(visible, (found) => {
          if (!mounted()) return;
          setCustomAudioMap((prev) => ({ ...prev, ...found }));
        });
      }
      setCloudReady(true);
    } catch (e) {
      console.warn("Fallo sincronizar la cuenta con Supabase:", e);
      if (mounted()) markSignedIn(u.id);
    }
  };

  // Escuchar sesión activa de Supabase Auth
  useEffect(() => {
    let alive = true;
    const mounted = () => alive;

    (async () => {
      try {
        // Si refrescar el token falla por la red (PC recién prendida, wifi conectando), reintentar
        // antes de mostrar la pantalla de entrada: la sesión guardada sigue siendo válida
        let {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();
        for (let i = 0; i < 3 && !session && sessionError && alive; i++) {
          await new Promise((res) => setTimeout(res, 1200 * (i + 1)));
          ({
            data: { session },
            error: sessionError,
          } = await supabase.auth.getSession());
        }
        if (session?.user && alive) {
          lastUserIdRef.current = session.user.id;
          markSignedIn(session.user.id);
          setAuthChecked(true);
          await applySession(session.user, mounted, false);
          return;
        }
      } catch (err) {
        console.warn("Supabase session check:", err);
      }
      if (alive) {
        setGoogleConnected(false);
        setAuthChecked(true);
        // Si entró por un link directo /project/:id?invite=... sin sesión iniciada, cargar el proyecto invitado
        if (typeof window !== "undefined" && window.location.pathname.startsWith("/project/")) {
          // Link nuevo: escuchar sin iniciar sesión lo que permite el link (proyecto entero o un track)
          let pendingShare: string | null = null;
          try {
            pendingShare = sessionStorage.getItem("eltablero_pending_share");
          } catch {}
          if (pendingShare) {
            const shared = await getProjectShareByToken(pendingShare);
            if (shared && shared !== "missing" && alive) {
              const proj = shared.project;
              syncedSigRef.current = { [proj.id]: JSON.stringify(proj) };
              setProjects([proj]);
              setProjectInvites({ [proj.id]: "listen" });
              setSelectedProjectId(proj.id);
              setInsideCubeOpen(true);
              setCloudReady(true);
              void hydrateProjectsAudioInBackground([proj], (found) => {
                if (!alive) return;
                setCustomAudioMap((prev) => ({ ...prev, ...found }));
              });
              return;
            }
          }
          const storedInvites = readStoredProjectInvites();
          const allProjs = await fetchUserProjectsFromSupabase();
          if (allProjs && alive) {
            const visible = allProjs.filter(
              (p) => p.visibility === "public" || Boolean(storedInvites[p.id])
            );
            const sigs: Record<string, string> = {};
            visible.forEach((p) => (sigs[p.id] = JSON.stringify(p)));
            syncedSigRef.current = sigs;
            setProjects(visible);
            setCloudReady(true);
            // Link directo a un proyecto PÚBLICO: se escucha sin pasar por la pantalla de entrada
            const linkedId = decodeURIComponent(window.location.pathname.replace("/project/", "")).trim();
            const linked = visible.find((p) => p.id === linkedId && p.visibility === "public");
            if (linked) {
              setProjectInvites((prev) => ({ ...prev, [linked.id]: prev[linked.id] || "listen" }));
              setSelectedProjectId(linked.id);
              setInsideCubeOpen(true);
            }
            void hydrateProjectsAudioInBackground(visible, (found) => {
              if (!alive) return;
              setCustomAudioMap((prev) => ({ ...prev, ...found }));
            });
          }
        }
      }
    })();

    // Login hecho en la ventanita de Google (iPhone, app en la pantalla de inicio): al volver a la app
    // se lee la sesión guardada para no quedar trabado en la pantalla de entrada
    const pickUpSession = () => {
      if (document.visibilityState !== "visible" || lastUserIdRef.current) return;
      void supabase.auth.getSession().then(({ data: { session } }) => {
        const u = session?.user;
        if (!alive || !u || lastUserIdRef.current) return;
        lastUserIdRef.current = u.id;
        setAuthChecked(true);
        markSignedIn(u.id);
        void applySession(u, mounted, true);
      });
    };
    document.addEventListener("visibilitychange", pickUpSession);
    window.addEventListener("pageshow", pickUpSession);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!alive) return;
      if (event === "SIGNED_OUT") {
        lastUserIdRef.current = null;
        syncedSigRef.current = {};
        try {
          localStorage.removeItem("eltablero_fast_snapshot_v3");
        } catch {}
        void fastCacheSet("eltablero_full_projects_v3", []);
        setGoogleConnected(false);
        setVerifyingAccount(false);
        setCloudReady(false);
        setProjects([]);
        setMeProfile(EMPTY_ME_PROFILE);
        setSavedProjectIds([]);
        setCurrentProject(STANDBY_PROJECT);
        setCurrentTrack(STANDBY_TRACK);
        setIsPlaying(false);
        setShowLanding(false);
        setAuthChecked(true);
        return;
      }
      const u = session?.user;
      if (!u) return;
      // Refrescos de token / foco de pestaña no deben reiniciar la app: solo reaccionar a un usuario nuevo
      if (lastUserIdRef.current === u.id) return;
      lastUserIdRef.current = u.id;
      setAuthChecked(true);
      markSignedIn(u.id);
      setTimeout(() => {
        applySession(u, mounted, true);
      }, 0);
    });

    return () => {
      alive = false;
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", pickUpSession);
      window.removeEventListener("pageshow", pickUpSession);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // El tipo de proyecto se detecta solo: 1 track = Single, 2-6 = EP, 7+ = LP
  useEffect(() => {
    const AUTO = ["Single", "EP", "LP", "Album"];
    const wanted = (n: number) => (n <= 1 ? "Single" : n <= 6 ? "EP" : "LP");
    const needs = projects.some(
      (p) =>
        ((meProfile.id && p.artistId === meProfile.id) || projectInvites[p.id] === "edit") &&
        AUTO.includes(p.type) &&
        p.tracks.length > 0 && // sin tracks (cargando, o recién importado en otra pestaña) no se toca
        p.type !== wanted(p.tracks.length)
    );
    if (!needs) return;
    setProjects((prev) =>
      prev.map((p) =>
        ((meProfile.id && p.artistId === meProfile.id) || projectInvites[p.id] === "edit") &&
        AUTO.includes(p.type) &&
        p.tracks.length > 0 &&
        p.type !== wanted(p.tracks.length)
          ? { ...p, type: wanted(p.tracks.length) as ProjectType }
          : p
      )
    );
  }, [projects, meProfile.id, projectInvites]);

  // Sincronización automática con la nube: sube archivos temporales y guarda proyectos propios o con invitación de edición.
  // Una sola corrida a la vez y SIN cancelar: si algo cambia mientras sube, al terminar vuelve a pasar con lo último
  // (antes cada cambio cancelaba la subida en curso y el mismo WAV se volvía a subir).
  const syncLatestRef = useRef<{ projects: Project[]; invites: Record<string, ProjectInviteRole>; meId: string }>({
    projects: [],
    invites: {},
    meId: "",
  });
  syncLatestRef.current = { projects, invites: projectInvites, meId: meProfile.id || "" };
  const syncRunningRef = useRef(false);
  const syncAgainRef = useRef(false);
  const runCloudSync = async () => {
    if (syncRunningRef.current) {
      syncAgainRef.current = true;
      return;
    }
    syncRunningRef.current = true;
    try {
      do {
        syncAgainRef.current = false;
        const { projects: list, invites, meId } = syncLatestRef.current;
        const editable = list.filter((p) => (meId && p.artistId === meId) || invites[p.id] === "edit");
        const pending = editable.filter((p) => syncedSigRef.current[p.id] !== JSON.stringify(p));
        if (pending.length === 0) break;
        setSyncStatus("saving");
        let failed = false;
        await Promise.all(
          pending.map(async (proj) => {
            const sig = JSON.stringify(proj);
            const saved = await saveProjectToSupabase(proj, proj.artistId || meId || "");
            if (!saved) {
              failed = true;
              syncedSigRef.current[proj.id] = sig; // no reintentar en bucle
              return;
            }
            const merged = mergePersistedUrls(proj, saved);
            syncedSigRef.current[proj.id] = JSON.stringify(merged);
            if (JSON.stringify(merged) !== sig) {
              setProjects((prev) =>
                prev.map((x) => {
                  if (x.id !== proj.id) return x;
                  const up = mergePersistedUrls(x, saved);
                  // si no hubo otros cambios mientras subía, marcar como sincronizado
                  if (JSON.stringify(x) === sig) syncedSigRef.current[proj.id] = JSON.stringify(up);
                  return up;
                })
              );
            }
          })
        );
        if (failed) {
          setSyncStatus("error");
          setTimeout(() => setSyncStatus((st) => (st === "error" ? "idle" : st)), 3500);
        } else {
          setSyncStatus("idle");
        }
      } while (syncAgainRef.current);
    } finally {
      syncRunningRef.current = false;
    }
  };
  // Subidas que fallaron (sin señal, servidor caído): el archivo sigue en este dispositivo mientras la
  // página esté abierta, así que se reintenta solo al volver la conexión y cada tanto (antes quedaba
  // el track sin audio hasta que tocaras algo del proyecto).
  const uploadRetryRef = useRef<Record<string, number>>({});
  useEffect(() => {
    const retry = (force: boolean) => {
      if (syncRunningRef.current || pendingUploadsCount() > 0) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      const { projects: list, invites, meId } = syncLatestRef.current;
      let any = false;
      for (const p of list) {
        if (!((meId && p.artistId === meId) || invites[p.id] === "edit") || !hasTransientMedia(p)) continue;
        const tries = uploadRetryRef.current[p.id] || 0;
        if (!force && tries >= 5) continue;
        uploadRetryRef.current[p.id] = force ? 0 : tries + 1;
        delete syncedSigRef.current[p.id];
        any = true;
      }
      if (any) void runCloudSync();
    };
    const onOnline = () => retry(true);
    window.addEventListener("online", onOnline);
    const id = window.setInterval(() => retry(false), 45000);
    return () => {
      window.removeEventListener("online", onOnline);
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const hasEditInvite = Object.values(projectInvites).includes("edit");
    if (!cloudReady || (!googleConnected && !hasEditInvite)) return;
    const t = setTimeout(() => void runCloudSync(), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, googleConnected, cloudReady, meProfile.id, projectInvites]);

  // "Tus me gusta": proyecto virtual con los tracks marcados con ♥ (primero en la Biblioteca)
  const likedProject: Project | null = (() => {
    if (!googleConnected) return null;
    const pool = [...projects, ...DEMO_PROJECTS];
    const byId = new Map<string, Track>();
    for (const p of pool) for (const t of p.tracks) if (!byId.has(t.id)) byId.set(t.id, { ...t, coverUrl: t.coverUrl || p.coverUrl });
    const tracks = likedTrackIds.map((id) => byId.get(id)).filter(Boolean) as Track[];
    return {
      ...STANDBY_PROJECT,
      id: LIKED_PROJECT_ID,
      title: "Tus me gusta",
      artist: meProfile.name || "Vos",
      artistId: "__liked__",
      type: "Playlist" as ProjectType,
      visibility: "private",
      status: "Privado",
      description: "",
      coverUrl: LIKED_COVER,
      c1: "#0c0c0e",
      c2: "#26262b",
      accent: "#ffffff",
      videos: [],
      tracks,
    };
  })();

  const activeProject: Project | null =
    (selectedProjectId === LIKED_PROJECT_ID ? likedProject : null) ||
    projects.find((p) => p.id === selectedProjectId) ||
    DEMO_PROJECTS.find((p) => p.id === selectedProjectId) ||
    projects.find((p) => p.artistId === meProfile.id) ||
    projects[0] ||
    null;

  /** Proyecto + links de audio para la tele (resuelve los que falten) */
  const buildTvMedia = async (project: Project): Promise<TvMedia> => {
    const list = project.tracks.slice(0, 60);
    const urls = await Promise.all(
      list.map(async (t) => t.customAudioUrl || customAudioMap[t.id] || (await resolveTrackAudioUrl(t.id).catch(() => undefined)))
    );
    return {
      project: { id: project.id, title: project.title, artist: project.artist, cover: project.coverUrl },
      tracks: list
        .map((t, i) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          url: urls[i] || "",
          cover: t.coverUrl || project.coverUrl,
          canvas: t.videoUrl,
          durationSec: t.durationSec,
        }))
        .filter((t) => /^https?:/.test(t.url)),
    };
  };

  // Cada pedido de play tiene su número: si mientras se busca el audio de un tema el usuario toca otro,
  // el primero ya no arranca (antes podía pisar al segundo y sonaba uno con la pantalla del otro).
  const playReqRef = useRef(0);
  const playTrack = (track: Track, project: Project, openFull = false, alreadyPlaying = false) => {
    if (keepContextRef.current) keepContextRef.current = false;
    else setPlayContext(null);
    if (remoteCtlRef.current.controlling) {
      if (remoteCtlRef.current.activeIsTv) {
        const send = remoteCtlRef.current.send;
        void buildTvMedia(project).then((media) => send({ action: "play_track", trackId: track.id, projectId: project.id, media }));
      } else remoteCtlRef.current.send({ action: "play_track", trackId: track.id, projectId: project.id });
      setCurrentTrack(track);
      setCurrentProject(project);
      if (openFull) setPlayerExpanded(true);
      return;
    }
    remoteCtlRef.current.claim();
    const isDifferentTrack = track.id !== currentTrack.id;
    if (!isDifferentTrack && isPlaying) {
      if (openFull) setPlayerExpanded(true);
      return;
    }
    if (!isDifferentTrack && !isPlaying) {
      togglePlay();
      if (openFull) setPlayerExpanded(true);
      return;
    }
    setCurrentTrack(track);
    setCurrentProject(project);
    setIsPlaying(true);
    sfx.play();
    const req = ++playReqRef.current;
    if (alreadyPlaying) {
      // el reproductor ya lo dejó sonando al terminar el anterior (segundo plano / celu bloqueado)
      sfx.adoptNativeAdvance(track.bpm, track.durationSec);
      if (openFull) setPlayerExpanded(true);
      return;
    }
    // si conviene el WAV y todavía no sabemos si este track lo tiene, se averigua antes de arrancar
    const hqUnknown = wantLossless() && hqAudioMap[track.id] === undefined && /^[0-9a-f-]{36}$/i.test(track.id);
    const knownAudio = hqUnknown ? undefined : pickAudio(track);
    // Desbloquear el audio en el mismo toque (iOS) antes de cualquier espera
    if (!knownAudio) sfx.primeAudio();
    if (knownAudio) {
      sfx.startGroove(
        track.bpm,
        track.audioFreq,
        knownAudio,
        track.durationSec,
        isDifferentTrack
      );
    } else {
      // Resolver desde IndexedDB (1ms) o Supabase bajo demanda si el usuario tocó Play enseguida
      void Promise.all([resolveTrackAudioUrl(track.id), wantLossless() ? resolveLosslessUrl(track.id) : null]).then(([resolved, hq]) => {
        if (resolved) {
          setCustomAudioMap((prev) => ({ ...prev, [track.id]: resolved }));
        }
        if (hq) setHqAudioMap((prev) => ({ ...prev, [track.id]: hq }));
        if (hq && resolved) setLosslessFallback(hq, resolved);
        if (req !== playReqRef.current) return; // ya se pidió otra cosa
        sfx.startGroove(
          track.bpm,
          track.audioFreq,
          hq && resolved ? hq : resolved,
          track.durationSec,
          isDifferentTrack
        );
      });
    }
    if (openFull) setPlayerExpanded(true);
  };

  const togglePlay = () => {
    if (remoteCtlRef.current.controlling) {
      remoteCtlRef.current.send({ action: "toggle" });
      setIsPlaying((v) => !v);
      return;
    }
    if (!isPlaying) remoteCtlRef.current.claim();
    if (isPlaying) {
      playReqRef.current += 1;
      setIsPlaying(false);
      sfx.pause();
      sfx.pauseGroove();
    } else {
      if (currentTrack.id === "standby-track") {
        const firstProj =
          projects.find((p) => p.tracks.length > 0) ||
          DEMO_PROJECTS.find((p) => p.tracks.length > 0);
        if (firstProj && firstProj.tracks[0]) {
          playTrack(firstProj.tracks[0], firstProj, false);
          return;
        }
      }
      setIsPlaying(true);
      sfx.play();
      const knownAudio = pickAudio(currentTrack);
      if (!knownAudio) sfx.primeAudio();
      if (knownAudio) {
        sfx.resumeGroove(
          currentTrack.bpm,
          currentTrack.audioFreq,
          knownAudio,
          currentTrack.durationSec
        );
      } else {
        const req = ++playReqRef.current;
        void resolveTrackAudioUrl(currentTrack.id).then((resolved) => {
          if (resolved) {
            setCustomAudioMap((prev) => ({ ...prev, [currentTrack.id]: resolved }));
          }
          if (req !== playReqRef.current) return;
          sfx.resumeGroove(
            currentTrack.bpm,
            currentTrack.audioFreq,
            resolved,
            currentTrack.durationSec
          );
        });
      }
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    if (remoteCtlRef.current.controlling) {
      remoteCtlRef.current.send({ action: "volume", value: nextVol });
      setVolume(nextVol);
      return;
    }
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    if (clamped > 0 && muted) {
      setMuted(false);
      sfx.setMuted(false);
    }
    sfx.setVolume(clamped);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    sfx.setMuted(next);
  };

  const togglePlayRef = useRef(togglePlay);
  // URL del audio del track del grabador (estable por track, así el grabador no lo vuelve a bajar)
  const recorderTrackRef = useRef<Track | null>(null);
  recorderTrackRef.current = recordingTrack?.track || null;
  const recorderAudioUrl = useCallback(async () => {
    const t = recorderTrackRef.current;
    if (!t) return undefined;
    return t.customAudioUrl || customAudioMap[t.id] || (await resolveTrackAudioUrl(t.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordingTrack?.track.id]);
  /** Abre el grabador de videos para un track (pausa lo que esté sonando: el tema lo pone el grabador) */
  const openRecorder = (t: Track, p?: Project | null) => {
    if (isPlaying) {
      setIsPlaying(false);
      sfx.pause();
      sfx.pauseGroove();
    }
    setRecordingTrack({ track: t, coverUrl: t.coverUrl || p?.coverUrl || null });
  };
  togglePlayRef.current = togglePlay;
  const hasEnteredInspectorRef = useRef(false);
  const inspectorTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    hasEnteredInspectorRef.current = false;
  }, [insideCubeOpen, selectedProjectId]);

  useEffect(() => {
    const INTERACTIVE_SELECTOR =
      'button, a, label, select, summary, input[type="range"], input[type="color"], [role="button"], .clean-track-row, .artist-dir-item, .filmstrip-thumb, .mini-art, .mini-meta, .prop-card, .upload-dropzone, .quick-proj-pill, .video-clip-remove-btn, .ios-seg-control button, .seg-pills button, .ios-icon-btn, .apple-btn, .mini-btn, .mini-play-btn';

    let pressedEl: Element | null = null;
    let hoveredEl: Element | null = null;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        sfx.press();
        togglePlayRef.current();
      } else if (e.key === "Escape" || e.key === "Backspace") {
        sfx.close();
        setEditingTrack(null);
        setEditProfileOpen(false);
        setAuthModalOpen(false);
        setInsideCubeOpen(false);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const match = target?.closest?.(INTERACTIVE_SELECTOR) || null;
      if (match) {
        pressedEl = match;
        sfx.press();
      }
    };

    const onPointerUp = () => {
      if (pressedEl) {
        pressedEl = null;
        sfx.release();
      }
    };

    const onPointerOver = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const match = target?.closest?.(INTERACTIVE_SELECTOR) || null;
      if (match && match !== hoveredEl) {
        hoveredEl = match;
        sfx.hover();
      } else if (!match) {
        hoveredEl = null;
      }
    };

    const onInputOrChange = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.tagName === "SELECT" ||
        (target.tagName === "INPUT" && (target as HTMLInputElement).type === "range")
      ) {
        sfx.tick();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    window.addEventListener("pointerup", onPointerUp, { capture: true });
    window.addEventListener("pointerover", onPointerOver, { passive: true });
    window.addEventListener("input", onInputOrChange, { passive: true });
    window.addEventListener("change", onInputOrChange, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown, { capture: true });
      window.removeEventListener("pointerup", onPointerUp, { capture: true });
      window.removeEventListener("pointerover", onPointerOver);
      window.removeEventListener("input", onInputOrChange);
      window.removeEventListener("change", onInputOrChange);
    };
  }, []);

  const stepTrack = (dir: 1 | -1) => {
    if (remoteCtlRef.current.controlling) {
      remoteCtlRef.current.send({ action: dir === 1 ? "next" : "prev" });
      return;
    }
    // Si va hacia adelante y hay canciones en la cola del usuario, reproducir la primera de la cola
    if (dir === 1 && userQueue.length > 0) {
      const [nextItem, ...rest] = userQueue;
      setUserQueue(rest);
      keepContextRef.current = true;
      playTrack(nextItem.track, nextItem.project, playerExpanded);
      return;
    }
    const ctxNext = contextStep(dir, true);
    if (ctxNext && ctxNext !== "end") {
      keepContextRef.current = true;
      playTrack(ctxNext.track, ctxNext.project, playerExpanded);
      return;
    }

    const list = currentProject.tracks;
    if (shuffle && list.length > 1) {
      const candidates = list.filter((t) => t.id !== currentTrack.id);
      const randomTrack = candidates[Math.floor(Math.random() * candidates.length)] || list[0];
      playTrack(randomTrack, currentProject, playerExpanded);
      return;
    }

    const idx = list.findIndex((t) => t.id === currentTrack.id);
    const nextIdx = (idx + dir + list.length) % list.length;
    const nextTrack = list[nextIdx] || list[0];
    playTrack(nextTrack, currentProject, playerExpanded);
  };

  // ==================== CONTROL REMOTO ENTRE DISPOSITIVOS ====================
  // Llave secreta del canal del control remoto (la tele la recibe al vincularse)
  const [playerKey, setPlayerKey] = useState<string | null>(null);
  const loadPlayerKey = async () => {
    const { data, error } = await supabase.rpc("my_player_key");
    if (!error && typeof data === "string") setPlayerKey(data);
  };
  useEffect(() => {
    if (googleConnected && meProfile.id) void loadPlayerKey();
    else setPlayerKey(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleConnected, meProfile.id]);
  const unlinkAllTvs = async () => {
    if (!window.confirm("¿Desconectar todas las teles vinculadas? Para volver a usarlas hay que vincularlas de nuevo.")) return;
    await remote.announceRekey();
    const { data, error } = await supabase.rpc("rotate_player_key");
    if (!error && typeof data === "string") setPlayerKey(data);
    setDevicePickerOpen(false);
  };
  const findTrackAnywhere = (trackId: string, projectId?: string): { track: Track; project: Project } | null => {
    const pool = [...projects, ...DEMO_PROJECTS];
    const proj = (projectId && pool.find((p) => p.id === projectId)) || pool.find((p) => p.tracks.some((t) => t.id === trackId));
    const track = proj?.tracks.find((t) => t.id === trackId);
    return proj && track ? { track, project: proj } : null;
  };
  const remote = useRemotePlayer({
    userId: googleConnected ? meProfile.id : null,
    channelKey: playerKey,
    onRekey: () => window.setTimeout(() => void loadPlayerKey(), 2500),
    getLocalState: () =>
      currentTrack.id === "standby-track"
        ? null
        : {
            trackId: currentTrack.id,
            projectId: currentProject.id,
            title: currentTrack.title,
            artist: currentTrack.artist,
            cover: currentTrack.coverUrl || currentProject.coverUrl,
            isPlaying,
            position: sfx.getPlaybackState().currentSec || 0,
            duration: playClock.get().durationSec,
            volume,
          },
    onCommand: (cmd) => {
      switch (cmd.action) {
        case "toggle":
          togglePlay();
          break;
        case "next":
          stepTrack(1);
          break;
        case "prev":
          stepTrack(-1);
          break;
        case "seek":
          sfx.seek(cmd.sec);
          break;
        case "volume":
          handleVolumeChange(cmd.value);
          break;
        case "pause_local":
          if (isPlaying) {
            setIsPlaying(false);
            sfx.pause();
            sfx.pauseGroove();
          }
          break;
        case "play_track":
        case "transfer": {
          const found = findTrackAnywhere(cmd.trackId, cmd.projectId);
          if (!found) break;
          if (found.track.id !== currentTrack.id || !isPlaying) playTrack(found.track, found.project, false);
          if (cmd.action === "transfer") {
            const pos = cmd.position;
            window.setTimeout(() => sfx.seek(pos), 400);
            if (!cmd.playing) window.setTimeout(() => togglePlay(), 450);
          }
          break;
        }
      }
      window.setTimeout(() => remote.publishNow(), 600);
    },
  });
  const activeRemoteIsTv = remote.devices.some((d) => d.deviceId === remote.activeDeviceId && d.kind === "tv");
  remoteCtlRef.current = { controlling: remote.controlling, send: remote.sendCmd, claim: remote.claim, activeIsTv: activeRemoteIsTv };
  const [devicePickerOpen, setDevicePickerOpen] = useState(false);

  // ==================== VINCULAR UNA TELE (/tv) ====================
  // La tele muestra un código; el celu (logueado) le manda por un canal temporal quién es.
  // La tele no recibe ninguna sesión: solo se suma al control remoto de esta cuenta.
  const [tvCode, setTvCode] = useState("");
  const [tvPairOpen, setTvPairOpen] = useState(false);
  const [tvPairStatus, setTvPairStatus] = useState<null | "sending" | "ok" | "fail">(null);
  const pairTv = async (raw: string) => {
    const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 6 || !meProfile.id || !playerKey) {
      setTvPairStatus("fail");
      return;
    }
    setTvPairStatus("sending");
    const ch = supabase.channel(`tvpair:${code}`, { config: { broadcast: { self: false } } });
    const ok = await new Promise<boolean>((resolve) => {
      let timer = 0;
      const done = (v: boolean) => {
        window.clearInterval(timer);
        resolve(v);
      };
      ch.on("broadcast", { event: "paired" }, () => done(true));
      ch.subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        const payload = { userId: meProfile.id, key: playerKey, name: meProfile.name, handle: meProfile.handle };
        let tries = 0;
        const send = () => {
          if (++tries > 6) return done(false);
          void ch.send({ type: "broadcast", event: "pair", payload });
        };
        send();
        timer = window.setInterval(send, 1500);
      });
    });
    void supabase.removeChannel(ch);
    setTvPairStatus(ok ? "ok" : "fail");
    if (ok) {
      sfx.pop();
      setTvCode("");
      window.setTimeout(() => {
        setTvPairOpen(false);
        setTvPairStatus(null);
      }, 2200);
    }
  };
  // Link del QR de la tele: eltablero.blog/?tv=CODIGO (si no hay sesión, se guarda para después del login)
  useEffect(() => {
    let code: string | null = null;
    try {
      const sp = new URLSearchParams(window.location.search);
      code = sp.get("tv");
      if (code) {
        sessionStorage.setItem("eltablero_pending_tv", code);
        sp.delete("tv");
        const q = sp.toString();
        window.history.replaceState(null, "", window.location.pathname + (q ? `?${q}` : ""));
      } else code = sessionStorage.getItem("eltablero_pending_tv");
    } catch {}
    if (!code || !googleConnected || !meProfile.id) return;
    try {
      sessionStorage.removeItem("eltablero_pending_tv");
    } catch {}
    setTvCode(code.toUpperCase());
    setTvPairOpen(true);
    setDevicePickerOpen(true);
    void pairTv(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleConnected, meProfile.id]);
  const activeRemoteDevice = remote.devices.find((d) => d.deviceId === remote.activeDeviceId);

  // ==================== ACTIVIDAD: latido "conectado / escuchando esto" ====================
  const isAdmin = meProfile.id === "927df5ff-0c13-4088-abc7-52dbf9dbd41b";
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [shareActivity, setShareActivity] = useState(true);
  useEffect(() => {
    setShareActivity(readShareActivity());
    try {
      // en compu queda abierto si lo dejaste abierto
      if (window.innerWidth >= 1100 && localStorage.getItem("eltablero_friends_open") === "1") setFriendsOpen(true);
    } catch {}
  }, []);
  const toggleFriends = (v?: boolean) => {
    setFriendsOpen((prev) => {
      const next = v ?? !prev;
      try {
        localStorage.setItem("eltablero_friends_open", next ? "1" : "0");
      } catch {}
      return next;
    });
  };
  // el registro de errores sabe quién es (para ver a quién le pasa qué)
  useEffect(() => {
    setErrorUser(googleConnected && meProfile.id ? meProfile.id : null);
  }, [googleConnected, meProfile.id]);

  // ==================== MENSAJES DIRECTOS ====================
  const dm = useDmInbox(googleConnected && meProfile.id ? meProfile.id : null);
  const [dmOpen, setDmOpen] = useState(false);
  const [dmStartWith, setDmStartWith] = useState<DmPerson | null>(null);
  const [dmShare, setDmShare] = useState<DmTrack | null>(null);
  const clearDmStart = useCallback(() => setDmStartWith(null), []);
  // mensaje nuevo con el panel cerrado: ¡pup!
  useEffect(() => {
    if (dm.lastIncoming && dm.lastIncoming.sender_id !== meProfile.id && !dmOpen) sfx.pop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dm.lastIncoming]);
  /** Track → mensaje (con link para abrirlo: público, o link de escucha si se puede crear) */
  const buildDmTrack = async (track: Track, project: Project): Promise<DmTrack> => {
    const origin = window.location.origin;
    let url: string | null = null;
    if (project.visibility === "public") url = `${origin}/project/${project.id}`;
    else {
      const tok = await createProjectShareToken(project.id, track.id, "listen").catch(() => null);
      if (tok && tok !== "missing") url = `${origin}/project/${project.id}?invite=${tok}`;
    }
    return {
      trackId: track.id,
      projectId: project.id,
      title: track.title,
      artist: track.artist,
      cover: track.coverUrl || project.coverUrl || null,
      projectTitle: project.title,
      url,
    };
  };
  // ==================== REPRODUCCIONES ====================
  // Se cuenta una al escuchar ~30 s (o casi entero si es corto). El servidor no cuenta la misma persona 2 veces en 10 min.
  const [playCounts, setPlayCounts] = useState<Record<string, number>>({});
  const playCountsAskedRef = useRef<Set<string>>(new Set());
  const loadPlayCounts = async (ids: string[], force = false) => {
    const want = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id) && (force || !playCountsAskedRef.current.has(id)));
    if (!want.length) return;
    want.forEach((id) => playCountsAskedRef.current.add(id));
    const { data } = await supabase.rpc("track_play_counts", { p_tracks: want.slice(0, 200) });
    if (Array.isArray(data)) {
      const got: Record<string, number> = {};
      (data as { track_id: string; plays: number }[]).forEach((r) => (got[r.track_id] = r.plays));
      setPlayCounts((prev) => ({ ...prev, ...got }));
    }
  };
  const fmtPlays = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".0", "")}k` : String(n));
  /** "▶ 1,2k" o null si el dueño lo tiene oculto (o no hay dato) */
  const playsLabel = (trackId: string) => (!playCounts[trackId] ? null : `▶ ${fmtPlays(playCounts[trackId])}`);
  const listenRef = useRef<{ id: string; secs: number; sent: boolean }>({ id: "", secs: 0, sent: false });
  /** Proyecto entero → mensaje (link público o de escucha si se puede crear) */
  const buildDmProject = async (project: Project): Promise<DmTrack> => {
    const origin = window.location.origin;
    let url: string | null = null;
    if (project.visibility === "public") url = `${origin}/project/${project.id}`;
    else {
      const tok = await createProjectShareToken(project.id, null, "listen").catch(() => null);
      if (tok && tok !== "missing") url = `${origin}/project/${project.id}?invite=${tok}`;
    }
    return {
      kind: "project",
      trackCount: project.tracks.length,
      trackId: project.tracks[0]?.id || "",
      projectId: project.id,
      title: project.title,
      artist: projectArtistLabel(project),
      cover: project.coverUrl || null,
      projectTitle: project.type,
      url,
    };
  };
  const activityRef = useRef<() => void>(() => {});
  activityRef.current = () => {
    if (!googleConnected || !meProfile.id || isGuest) return;
    const rs = remote.controlling ? remote.remoteState : null;
    const standby = currentTrack.id === "standby-track";
    const playingNow = rs ? rs.isPlaying : isPlaying && !standby;
    // pestaña escondida y sin música: no avisar (así figura desconectado a los 2 min)
    if (document.visibilityState !== "visible" && !playingNow) return;
    void reportActivity(meProfile.id, {
      trackId: rs ? rs.trackId : standby ? null : currentTrack.id,
      trackTitle: rs ? rs.title : standby ? null : currentTrack.title,
      artist: rs ? rs.artist : standby ? null : currentTrack.artist,
      projectId: rs ? rs.projectId : standby ? null : currentProject.id,
      projectTitle: rs ? findTrackAnywhere(rs.trackId, rs.projectId)?.project.title || null : standby ? null : currentProject.title,
      coverUrl: rs ? rs.cover || null : standby ? null : currentTrack.coverUrl || currentProject.coverUrl || null,
      isPlaying: playingNow,
      device: (rs ? activeRemoteDevice?.name : remote.devices.find((d) => d.isMe)?.name) || "web",
      share: shareActivity,
    });
  };
  useEffect(() => {
    if (!googleConnected || !meProfile.id) return;
    const t = window.setTimeout(() => activityRef.current(), 1500);
    return () => window.clearTimeout(t);
  }, [googleConnected, meProfile.id, currentTrack.id, isPlaying, remote.controlling, remote.remoteState?.trackId, remote.remoteState?.isPlaying, shareActivity]);
  useEffect(() => {
    if (!googleConnected || !meProfile.id) return;
    const id = window.setInterval(() => activityRef.current(), 45000);
    const onVis = () => document.visibilityState === "visible" && activityRef.current();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [googleConnected, meProfile.id]);

  // Contar la reproducción: suena acá, o en una tele manejada desde acá (la tele no tiene sesión)
  const countingTrackId =
    !remote.controlling && isPlaying && currentTrack.id !== "standby-track"
      ? currentTrack.id
      : remote.controlling && activeRemoteIsTv && remote.remoteState?.isPlaying
        ? remote.remoteState.trackId
        : null;
  useEffect(() => {
    if (!countingTrackId || !googleConnected || !meProfile.id || isGuest) return;
    if (listenRef.current.id !== countingTrackId) listenRef.current = { id: countingTrackId, secs: 0, sent: false };
    const dur = (countingTrackId === currentTrack.id ? currentTrack.durationSec : remote.remoteState?.duration) || 0;
    const need = dur > 0 ? Math.min(30, dur * 0.9) : 30;
    const id = window.setInterval(() => {
      const L = listenRef.current;
      if (L.sent || L.id !== countingTrackId) return;
      L.secs += 1;
      if (L.secs >= need) {
        L.sent = true;
        const dbId = toDbId(countingTrackId);
        if (!/^[0-9a-f-]{36}$/i.test(countingTrackId)) return; // los de ejemplo no cuentan
        void supabase.rpc("register_play", { p_track: dbId }).then(({ data }) => {
          if (data === true) setPlayCounts((prev) => (prev[countingTrackId] === undefined ? prev : { ...prev, [countingTrackId]: prev[countingTrackId] + 1 }));
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countingTrackId, googleConnected, meProfile.id]);
  useEffect(() => {
    const ids = [...(activeProject?.tracks.map((t) => t.id) || []), currentTrack.id];
    void loadPlayCounts(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProject?.id, activeProject?.tracks.length, currentTrack.id]);

  const [PlayerComp, setPlayerComp] = useState<PerformativePlayerComp | null>(() => performativePlayerCache);
  useEffect(() => {
    if (playerExpanded && !PlayerComp) void loadPerformativePlayer().then((C) => setPlayerComp(() => C));
  }, [playerExpanded, PlayerComp]);
  // Precargar el código del reproductor grande en segundo plano (el primer toque ya no espera la descarga)
  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadPerformativePlayer().then((C) => setPlayerComp(() => C));
    }, 1200);
    return () => window.clearTimeout(t);
  }, []);

  // WAV originales (máxima calidad). Se usan si la preferencia es "WAV" y la conexión da; si se traba, el
  // reproductor pasa solo al MP3 320 (setLosslessFallback).
  const [hqAudioMap, setHqAudioMap] = useState<Record<string, string>>({});
  const prefetchLossless = (tracks: Track[]) => {
    if (!wantLossless()) return;
    const missing = tracks.filter((t) => hqAudioMap[t.id] === undefined && /^[0-9a-f-]{36}$/i.test(t.id)).slice(0, 12);
    if (!missing.length) return;
    void Promise.all(missing.map(async (t) => [t.id, (await resolveLosslessUrl(t.id)) || ""] as const)).then((pairs) =>
      setHqAudioMap((prev) => ({ ...prev, ...Object.fromEntries(pairs) }))
    );
  };
  /** Qué archivo suena: el WAV si corresponde (con el MP3 de respaldo), si no el MP3 */
  const pickAudio = (t: Track, mp3?: string) => {
    const base = mp3 || t.customAudioUrl || customAudioMap[t.id];
    const hq = wantLossless() && hqAudioMap[t.id] && !isLosslessBlocked(hqAudioMap[t.id]) ? hqAudioMap[t.id] : "";
    if (hq && base) {
      setLosslessFallback(hq, base);
      return hq;
    }
    return base;
  };

  // Buscar por adelantado las URLs de audio del proyecto abierto y del que suena (así el play es instantáneo)
  const prefetchAudioFor = (tracks: Track[]) => {
    prefetchLossless(tracks);
    const missing = tracks.filter((t) => !t.customAudioUrl && !customAudioMap[t.id]).slice(0, 12);
    if (missing.length === 0) return;
    void Promise.all(
      missing.map(async (t) => {
        const url = await resolveTrackAudioUrl(t.id).catch(() => undefined);
        return url ? ([t.id, url] as const) : null;
      })
    ).then((pairs) => {
      const found = pairs.filter(Boolean) as (readonly [string, string])[];
      if (found.length) setCustomAudioMap((prev) => ({ ...prev, ...Object.fromEntries(found) }));
    });
  };
  useEffect(() => {
    if (activeProject && !activeProject.id.startsWith("__")) prefetchAudioFor(activeProject.tracks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProject?.id]);
  useEffect(() => {
    if (currentProject && currentProject.id !== "standby") prefetchAudioFor(currentProject.tracks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProject?.id]);

  // Al pasar a ser control remoto, este dispositivo deja de sonar (sin mandar órdenes)
  useEffect(() => {
    if (!remote.controlling) return;
    sfx.pause();
    sfx.pauseGroove();
  }, [remote.controlling]);

  // Controlando otro dispositivo: el mini-reproductor muestra lo que suena allá
  useEffect(() => {
    const rs = remote.remoteState;
    if (!remote.controlling || !rs) return;
    const found = findTrackAnywhere(rs.trackId, rs.projectId);
    if (found && found.track.id !== currentTrack.id) {
      setCurrentTrack(found.track);
      setCurrentProject(found.project);
    }
    setIsPlaying(rs.isPlaying);
    const drift = rs.isPlaying ? (Date.now() - rs.at) / 1000 : 0;
    setMiniPlayback({ currentSec: Math.min(rs.duration || 0, rs.position + drift), durationSec: rs.duration || 1 });
    setVolume(rs.volume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote.remoteState, remote.controlling]);

  const transferPlayback = (deviceId: string) => {
    sfx.tap();
    setDevicePickerOpen(false);
    if (deviceId === remote.myDeviceId) {
      // traer la música acá, desde donde iba
      const rs = remote.remoteState;
      remote.transferTo(deviceId, null);
      if (rs) {
        const found = findTrackAnywhere(rs.trackId, rs.projectId);
        if (found) {
          remoteCtlRef.current.controlling = false;
          playTrack(found.track, found.project, false);
          window.setTimeout(() => sfx.seek(rs.position + (rs.isPlaying ? (Date.now() - rs.at) / 1000 : 0)), 400);
        }
      }
      return;
    }
    const pos = sfx.getPlaybackState().currentSec || 0;
    const current = {
      trackId: currentTrack.id,
      projectId: currentProject.id,
      position: pos,
      playing: isPlaying || currentTrack.id !== "standby-track",
    };
    if (remote.devices.some((d) => d.deviceId === deviceId && d.kind === "tv")) {
      const proj = currentProject;
      void buildTvMedia(proj).then((media) => remote.transferTo(deviceId, { ...current, media }));
    } else remote.transferTo(deviceId, current);
    if (isPlaying) {
      sfx.pause();
      sfx.pauseGroove();
    }
  };

  // Widget nativo de iPhone / Android (pantalla de bloqueo, Control Center, AirPods):
  // título, artistas y tapa del track actual, igual que [untitled] / Spotify.
  const mediaSessionCtlRef = useRef({ toggle: () => {}, step: (_d: 1 | -1) => {}, playing: false });
  mediaSessionCtlRef.current = { toggle: togglePlay, step: stepTrack, playing: isPlaying };

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    if (currentTrack.id === "standby-track") {
      ms.metadata = null;
      return;
    }
    const artists = [currentTrack.artist, currentTrack.feat && `feat. ${currentTrack.feat}`]
      .filter(Boolean)
      .join(" ");
    const rawCover = currentTrack.coverUrl || currentProject.coverUrl || "/icon.png";
    const cover = rawCover.startsWith("/") ? `${window.location.origin}${rawCover}` : rawCover;
    const prodLine =
      currentTrack.prod && currentTrack.prod !== currentTrack.artist
        ? `${artists} · prod. ${currentTrack.prod}`
        : artists;
    try {
      ms.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: prodLine,
        album: currentProject.title,
        artwork: [96, 192, 256, 384, 512].map((s) => ({ src: cover, sizes: `${s}x${s}` })),
      });
    } catch {
      /* algunos navegadores rechazan data URLs enormes: dejamos solo título */
      ms.metadata = new MediaMetadata({ title: currentTrack.title, artist: prodLine, album: currentProject.title });
    }
  }, [
    currentTrack.id,
    currentTrack.title,
    currentTrack.artist,
    currentTrack.feat,
    currentTrack.prod,
    currentTrack.coverUrl,
    currentProject.title,
    currentProject.coverUrl,
  ]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    ms.playbackState = isPlaying ? "playing" : "paused";
  }, [isPlaying]);

  // Alto REAL de pantalla para la web app instalada (iOS standalone + barra de estado translúcida):
  // ahí 100vh/100dvh miden "pantalla - barra de estado" y queda una franja negra abajo.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;
    const standalone =
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      window.matchMedia("(display-mode: standalone)").matches;
    // solo iPhone/iPad: en la Mac (app del Dock) la ventana es más chica que la pantalla y se cortaba abajo
    const iosLike = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const apply = () => {
      let h = window.innerHeight;
      if (standalone && iosLike) {
        const portrait = window.matchMedia("(orientation: portrait)").matches;
        const screenH = portrait
          ? Math.max(window.screen.height, window.screen.width)
          : Math.min(window.screen.height, window.screen.width);
        h = Math.max(h, screenH);
      }
      root.style.setProperty("--app-h", `${h}px`);
      root.classList.toggle("is-standalone", standalone);
    };
    apply();
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    return () => {
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
    };
  }, []);

  // Fin de track con el evento nativo `ended` (en iPhone los timers se congelan en segundo plano)
  useEffect(() => {
    sfx.setOnEnded(() => onTrackEndedRef.current());
    // El sistema pausó o reanudó el audio (llamada, otra app, auriculares): la pantalla lo refleja
    sfx.setOnExternalState((playing) => {
      if (remoteCtlRef.current.controlling) return;
      setIsPlaying(playing);
    });
    return () => {
      sfx.setOnEnded(null);
      sfx.setOnExternalState(null);
    };
  }, []);

  // Posición/duración para la barra del widget del Control Center / pantalla de bloqueo
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    if (!ms.setPositionState) return;
    let lastKey = "";
    const push = () => {
      const c = playClock.get();
      if (!(c.durationSec > 0)) return;
      const key = `${c.durationSec}:${Math.floor(c.currentSec / 5)}`;
      if (key === lastKey) return;
      lastKey = key;
      try {
        ms.setPositionState({
          duration: c.durationSec,
          playbackRate: 1,
          position: Math.min(c.durationSec, Math.max(0, c.currentSec)),
        });
      } catch {}
    };
    push();
    return playClock.subscribe(push);
  }, [currentTrack.id]);

  // Controles del widget: se (re)registran en cada track, porque iOS los asocia al audio que suena
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(a, h);
      } catch {}
    };
    // Sin seekbackward/seekforward: si están, iOS muestra ±10 s en vez de anterior/siguiente
    set("seekbackward", null);
    set("seekforward", null);
    set("play", () => {
      if (!mediaSessionCtlRef.current.playing) mediaSessionCtlRef.current.toggle();
    });
    set("pause", () => {
      if (mediaSessionCtlRef.current.playing) mediaSessionCtlRef.current.toggle();
    });
    set("previoustrack", () => {
      // Como Spotify: si van más de 3 s, "anterior" vuelve al principio del track
      const st = sfx.getPlaybackState();
      if (st.currentSec > 3) {
        sfx.seek(0);
        return;
      }
      mediaSessionCtlRef.current.step(-1);
    });
    set("nexttrack", () => mediaSessionCtlRef.current.step(1));
    set("seekto", (d) => {
      if (typeof d.seekTime === "number") sfx.seek(d.seekTime);
    });
    set("stop", () => {
      if (mediaSessionCtlRef.current.playing) mediaSessionCtlRef.current.toggle();
    });
  }, [currentTrack.id, isPlaying]);

  // ==================== QUÉ SUENA DESPUÉS (calculado de antemano) ====================
  // Mismo orden que al terminar un tema: repetir uno → cola manual → fila de contexto → proyecto → repetir todo.
  type NextPlan = { kind: "repeat" | "queue" | "context" | "project" | "stop"; entry?: QueueEntry };
  const planNext = (): NextPlan => {
    if (currentTrack.id === "standby-track") return { kind: "stop" };
    if (repeatMode === "one") return { kind: "repeat", entry: { track: currentTrack, project: currentProject } };
    if (userQueue.length > 0) return { kind: "queue", entry: userQueue[0] };
    const ctxNext = contextStep(1, repeatMode === "all");
    if (ctxNext === "end") return { kind: "stop" };
    if (ctxNext) return { kind: "context", entry: ctxNext };
    const list = currentProject.tracks;
    const idx = list.findIndex((t) => t.id === currentTrack.id);
    if (list.length > 1 && idx >= 0 && idx < list.length - 1) return { kind: "project", entry: { track: list[idx + 1], project: currentProject } };
    if (repeatMode === "all" && list.length > 1) return { kind: "project", entry: { track: list[0], project: currentProject } };
    return { kind: "stop" };
  };
  const nextPlanRef = useRef<{ forTrackId: string; plan: NextPlan } | null>(null);
  const [nextPlanState, setNextPlanState] = useState<{ forTrackId: string; plan: NextPlan } | null>(null);
  // (el aleatorio de la fila se elige una sola vez por tema, así lo que se carga es lo que suena)
  useEffect(() => {
    const np = { forTrackId: currentTrack.id, plan: planNext() };
    nextPlanRef.current = np;
    setNextPlanState(np);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack.id, userQueue, playContext, repeatMode, shuffle, currentProject.id]);
  const plannedNext = nextPlanState?.forTrackId === currentTrack.id ? nextPlanState.plan : null;
  const plannedNextId = plannedNext?.entry?.track.id || "";
  // Conseguir YA el link del siguiente (con la app activa) y dejarlo cargado en el reproductor
  useEffect(() => {
    const e = plannedNext?.entry;
    if (!e || plannedNext.kind === "repeat" || !/^[0-9a-f-]{36}$/i.test(e.track.id)) {
      setNextUp(null);
      return;
    }
    if (!e.track.customAudioUrl && !customAudioMap[e.track.id]) {
      void resolveTrackAudioUrl(e.track.id).then((u) => u && setCustomAudioMap((prev) => ({ ...prev, [e.track.id]: u })));
    }
    if (wantLossless() && hqAudioMap[e.track.id] === undefined) {
      void resolveLosslessUrl(e.track.id).then((u) => setHqAudioMap((prev) => ({ ...prev, [e.track.id]: u || "" })));
    }
    setNextUp(pickAudio(e.track) || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plannedNextId, plannedNext?.kind, customAudioMap[plannedNextId], hqAudioMap[plannedNextId]]);

  onTrackEndedRef.current = () => {
    // Lo planeado de antemano (es lo que el reproductor ya dejó sonando si cambió solo)
    const planned = nextPlanRef.current?.forTrackId === currentTrack.id ? nextPlanRef.current.plan : null;
    const native = sfx.takeNativeAdvance();
    if (planned && planned.entry && planned.kind !== "repeat") {
      if (planned.kind === "queue") setUserQueue((q) => q.slice(1));
      if (planned.kind !== "project") keepContextRef.current = true;
      playTrack(planned.entry.track, planned.entry.project, playerExpanded, native);
      return;
    }
    if (repeatMode === "one") {
      sfx.seek(0);
      sfx.resumeGroove(
        currentTrack.bpm,
        currentTrack.audioFreq,
        pickAudio(currentTrack),
        currentTrack.durationSec
      );
      return;
    }

    if (userQueue.length > 0) {
      const [nextItem, ...rest] = userQueue;
      setUserQueue(rest);
      keepContextRef.current = true;
      playTrack(nextItem.track, nextItem.project, playerExpanded);
      return;
    }
    const ctxNext = contextStep(1, repeatMode === "all");
    if (ctxNext === "end") {
      setIsPlaying(false);
      sfx.stopGroove(false);
      sfx.seek(0);
      setMiniPlayback((prev) => ({ ...prev, currentSec: 0 }));
      return;
    }
    if (ctxNext) {
      keepContextRef.current = true;
      playTrack(ctxNext.track, ctxNext.project, playerExpanded);
      return;
    }

    const list = currentProject.tracks;
    const idx = list.findIndex((t) => t.id === currentTrack.id);

    // Si el proyecto tiene más canciones después de la actual, pasa a la siguiente
    if (list.length > 1 && idx >= 0 && idx < list.length - 1) {
      playTrack(list[idx + 1], currentProject, playerExpanded);
      return;
    }

    // Si tiene activado repetir todo el álbum y hay más de 1 track, vuelve al primero
    if (repeatMode === "all" && list.length > 1) {
      playTrack(list[0], currentProject, playerExpanded);
      return;
    }

    // Cuando una canción sola termina (o termina el proyecto sin repeat), termina ahí y se frena limpio
    setIsPlaying(false);
    sfx.stopGroove(false);
    sfx.seek(0);
    setMiniPlayback((prev) => ({ ...prev, currentSec: 0 }));
  };

  // Actualizar metadata completable del proyecto (tipo, atributos, zona, año, estado, etc.)
  const updateProjectMeta = (projectId: string, patch: Partial<Project>) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const updated = { ...p, ...patch };
        if (currentProject.id === p.id) setCurrentProject(updated);
        return updated;
      })
    );
  };

  const handleAddTrackToProject = async (
    projectId: string,
    newTrack: Track,
    insertIndex: number,
    customAudioUrl?: string
  ) => {
    if (customAudioUrl) {
      setCustomAudioMap((prev) => ({ ...prev, [newTrack.id]: customAudioUrl }));
    }
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const copy = [...p.tracks];
        const safeIdx = Math.max(0, Math.min(copy.length, insertIndex));
        copy.splice(safeIdx, 0, newTrack);
        const updated = { ...p, tracks: copy };
        if (currentProject.id === p.id) setCurrentProject(updated);
        return updated;
      })
    );
    setSelectedProjectId(projectId);
    // La sincronización con la nube (archivos incluidos) la hace el efecto de sync
  };

  const handleUploadProjectVideo = (projectId: string, file: File) => {
    const url = URL.createObjectURL(file);
    const isImage =
      file.type.startsWith("image/") || /\.(gif|png|jpe?g|webp|avif)$/i.test(file.name);
    const newClip: ProjectVideoClip = {
      id: `clip-${Date.now()}`,
      label: file.name,
      kind: "uploaded",
      stylePreset: "vhs-grain",
      url,
      mediaType: isImage ? "image" : "video",
      c1: "#111111",
      c2: "#e11d48",
    };
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const updated = { ...p, videos: [newClip, ...p.videos] };
        if (currentProject.id === p.id || currentProject.id === "standby-project") {
          setCurrentProject(updated);
        }
        return updated;
      })
    );
  };

  const handleRemoveProjectVideo = (projectId: string, clipId: string) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const updated = {
          ...p,
          videos: p.videos.filter((v) => v.id !== clipId),
        };
        if (currentProject.id === p.id) {
          setCurrentProject(updated);
        }
        return updated;
      })
    );
  };

  const handleDeleteProject = (projectId: string) => {
    if (projectId === LIKED_PROJECT_ID) return; // "Tus me gusta" no se borra: se vacía quitando los ♥
    if (googleConnected) {
      deleteProjectFromSupabase(projectId).then();
    }
    delete syncedSigRef.current[projectId];
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== projectId);
      if (next.length === 0) {
        setSelectedProjectId("");
        setInsideCubeOpen(false);
        setCurrentProject(STANDBY_PROJECT);
        setCurrentTrack(STANDBY_TRACK);
        setIsPlaying(false);
        sfx.stopGroove();
        return [];
      }
      if (selectedProjectId === projectId && next[0]) {
        setSelectedProjectId(next[0].id);
      }
      if (currentProject.id === projectId && next[0]) {
        setCurrentProject(next[0]);
        if (next[0].tracks[0]) setCurrentTrack(next[0].tracks[0]);
      }
      return next;
    });
    sfx.close();
  };

  const handleDeleteTrack = (projectId: string, trackId: string) => {
    if (googleConnected) {
      deleteTrackFromSupabase(trackId).then();
    }
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const nextTracks = p.tracks.filter((t) => t.id !== trackId);
        const updated = { ...p, tracks: nextTracks };
        if (currentProject.id === p.id) {
          setCurrentProject(updated);
          if (currentTrack.id === trackId && nextTracks[0]) {
            setCurrentTrack(nextTracks[0]);
          }
        }
        return updated;
      })
    );
    if (editingTrack?.id === trackId) setEditingTrack(null);
    sfx.close();
  };

  const handleDeleteTrackById = (trackId: string) => {
    const owner = projects.find((p) => p.tracks.some((t) => t.id === trackId));
    if (owner) {
      handleDeleteTrack(owner.id, trackId);
    }
  };

  const handleSaveEditedTrack = (updatedTrack: Track) => {
    setProjects((prev) =>
      prev.map((p) => {
        const hasTrack = p.tracks.some((t) => t.id === updatedTrack.id);
        if (!hasTrack) return p;
        const nextTracks = p.tracks.map((t) => (t.id === updatedTrack.id ? updatedTrack : t));
        const nextProj = { ...p, tracks: nextTracks };
        if (currentProject.id === p.id) setCurrentProject(nextProj);
        return nextProj;
      })
    );
    if (currentTrack.id === updatedTrack.id) {
      setCurrentTrack(updatedTrack);
      if (isPlaying) {
        sfx.startGroove(
          updatedTrack.bpm,
          updatedTrack.audioFreq,
          pickAudio(updatedTrack),
          updatedTrack.durationSec,
          false
        );
      }
    }
    // Editor de un solo track (sin permiso sobre el proyecto): se guarda solo esa fila en la nube
    const ownerProj = projects.find((p) => p.tracks.some((t) => t.id === updatedTrack.id));
    if (
      ownerProj &&
      trackInvites[updatedTrack.id] === "edit" &&
      !(meProfile.id && ownerProj.artistId === meProfile.id) &&
      projectInvites[ownerProj.id] !== "edit"
    ) {
      void saveSharedTrackMeta(updatedTrack, ownerProj.id);
    }
    setEditingTrack(null);
    sfx.drop();
  };

  const handleSaveTrackAndClip = (updatedTrack: Track, updatedClip?: ProjectVideoClip) => {
    setProjects((prev) =>
      prev.map((p) => {
        const hasTrack = p.tracks.some((t) => t.id === updatedTrack.id);
        if (!hasTrack) return p;
        const nextTracks = p.tracks.map((t) => (t.id === updatedTrack.id ? updatedTrack : t));
        let nextVideos = p.videos;
        if (updatedClip) {
          if (p.videos && p.videos.some((v) => v.url === updatedClip.url)) {
            nextVideos = p.videos.map((v) => (v.url === updatedClip.url ? updatedClip : v));
          } else {
            nextVideos = [updatedClip, ...(p.videos || [])];
          }
        }
        const nextProj = { ...p, tracks: nextTracks, videos: nextVideos };
        if (currentProject.id === p.id) setCurrentProject(nextProj);
        if (googleConnected) {
          saveProjectToSupabase(nextProj).catch(() => {});
        }
        return nextProj;
      })
    );
    if (currentTrack.id === updatedTrack.id) {
      setCurrentTrack(updatedTrack);
      sfx.initTrackModifiers(updatedTrack.pitchShift ?? 0, updatedTrack.tempoMultiplier ?? 1.0);
    }
  };

  const handleUploadProjectTrack = async (projectId: string, file: File) => {
    setUploadingTrackProjectId(projectId);
    try {
      const objectUrl = URL.createObjectURL(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      const [analysis, cloudAudioUrl] = await Promise.all([
        analyzeAudioFile(file),
        googleConnected ? uploadMediaToSupabase(file, "tracks") : Promise.resolve(null),
      ]);
      const finalAudioUrl = cloudAudioUrl || objectUrl;
      const newTrack: Track = {
        id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanName,
        artist: meProfile.name || meProfile.handle,
        prod: meProfile.name || meProfile.handle,
        bpm: analysis.bpm,
        key: analysis.key,
        duration: analysis.duration,
        durationSec: analysis.durationSec,
        version: 1,
        glyph: "01",
        c1: "#ffffff",
        c2: "#888888",
        accent: "#ffffff",
        audioFreq: 80,
        customAudioUrl: finalAudioUrl,
      };
      if (finalAudioUrl) {
        setCustomAudioMap((prev) => ({ ...prev, [newTrack.id]: finalAudioUrl }));
      }
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          const nextTracks = [
            ...p.tracks,
            {
              ...newTrack,
              glyph: String(p.tracks.length + 1).padStart(2, "0"),
            },
          ];
          const nextProj = { ...p, tracks: nextTracks };
          if (currentProject.id === p.id) setCurrentProject(nextProj);
          return nextProj;
        })
      );
      sfx.drop();
    } finally {
      setUploadingTrackProjectId((prev) => (prev === projectId ? null : prev));
    }
  };

  const handleUploadMultipleProjectTracks = async (
    projectId: string,
    fileList: FileList | File[]
  ) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploadingTrackProjectId(projectId);
    try {
      const createdTracks: Track[] = [];
      const newAudioEntries: Record<string, string> = {};
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const objectUrl = URL.createObjectURL(file);
        const cleanName = file.name.replace(/\.[^/.]+$/, "");
        const [analysis, cloudAudioUrl] = await Promise.all([
          analyzeAudioFile(file),
          googleConnected ? uploadMediaToSupabase(file, "tracks") : Promise.resolve(null),
        ]);
        const finalAudioUrl = cloudAudioUrl || objectUrl;
        const tr: Track = {
          id: `tr-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          title: cleanName,
          artist: meProfile.name || meProfile.handle,
          prod: meProfile.name || meProfile.handle,
          bpm: analysis.bpm,
          key: analysis.key,
          duration: analysis.duration,
          durationSec: analysis.durationSec,
          version: 1,
          glyph: String(i + 1).padStart(2, "0"),
          c1: "#ffffff",
          c2: "#888888",
          accent: "#ffffff",
          audioFreq: 80,
          customAudioUrl: finalAudioUrl,
        };
        createdTracks.push(tr);
        if (finalAudioUrl) {
          newAudioEntries[tr.id] = finalAudioUrl;
        }
      }
      if (Object.keys(newAudioEntries).length > 0) {
        setCustomAudioMap((prev) => ({ ...prev, ...newAudioEntries }));
      }
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          const baseLen = p.tracks.length;
          const nextTracks = [
            ...p.tracks,
            ...createdTracks.map((tr, idx) => ({
              ...tr,
              glyph: String(baseLen + idx + 1).padStart(2, "0"),
            })),
          ];
          const nextProj = { ...p, tracks: nextTracks };
          if (currentProject.id === p.id) setCurrentProject(nextProj);
          return nextProj;
        })
      );
      sfx.drop();
    } finally {
      setUploadingTrackProjectId((prev) => (prev === projectId ? null : prev));
    }
  };

  const handleSaveEditedProject = (updatedProject: Project) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === updatedProject.id ? updatedProject : p))
    );
    if (currentProject.id === updatedProject.id) {
      setCurrentProject(updatedProject);
    }
    setEditingProject(null);
    sfx.drop();
  };

  // Pantalla de credenciales: crea el perfil con lo que eligió la persona y recién ahí entra a la app
  const handleCompleteOnboarding = async (r: {
    name: string;
    handle: string;
    accountType: "artista" | "oyente";
    avatarUrl?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!onboarding) return { success: false, error: "Sesión no encontrada. Volvé a entrar." };
    const u = onboarding.user;
    // La foto (data URL achicada) va a Storage; si el bucket no responde queda como data URL compacta
    let avatarUrl = r.avatarUrl;
    if (avatarUrl?.startsWith("data:")) {
      try {
        const blob = await (await fetch(avatarUrl)).blob();
        avatarUrl = (await uploadMediaToSupabase(blob, "avatars")) || avatarUrl;
      } catch {}
    }
    const res = await saveUserProfileToSupabase({
      id: u.id,
      handle: r.handle,
      name: r.name,
      role: r.accountType === "oyente" ? "Oyente" : "Artista",
      accountType: r.accountType,
      avatarUrl,
    });
    if (!res.success) return { success: false, error: res.error };
    try {
      localStorage.setItem(`eltablero_role_${u.id}`, r.accountType);
    } catch {}
    // Servidor sin migración de pases: se gasta el pase con el sistema viejo
    if (onboarding.inviteMode === "legacy" && onboarding.pendingInvite) {
      void consumeInviteCode(onboarding.pendingInvite, u.id, res.cleanHandle || r.handle);
    }
    setOnboarding(null);
    await applySession(u, () => true, true);
    return { success: true };
  };

  const handleSaveProfileAndHandle = async (
    updated: Partial<ArtistProfile> & { name: string; handle: string; email?: string }
  ): Promise<{ success: boolean; error?: string }> => {
    let userId = meProfile.id;
    if (!userId) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user) userId = session.user.id;
    }

    if (!userId) {
      const rawH = updated.handle
        .replace(/^@+/, "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9._]/g, "");
      const cleanHandle = `@${rawH || "artista"}`;
      setMeProfile((prev) => ({
        ...prev,
        ...updated,
        handle: cleanHandle,
      }));
      return { success: true };
    }

    const res = await saveUserProfileToSupabase({
      id: userId,
      handle: updated.handle,
      name: updated.name,
      role: updated.role ?? meProfile.role,
      zone: updated.zone ?? meProfile.zone,
      crew: updated.crew ?? meProfile.crew,
      bio: updated.bio ?? meProfile.bio,
      color: updated.color || meProfile.color,
      stickers: updated.stickers ?? meProfile.stickers,
      avatarUrl: updated.avatarUrl || meProfile.avatarUrl,
      accountType: updated.accountType ?? meProfile.accountType,
    });

    if (res.success && res.cleanHandle) {
      try {
        localStorage.setItem(`eltablero_role_${userId}`, updated.accountType ?? meProfile.accountType ?? "artista");
      } catch {}
      setMeProfile((prev) => ({
        ...prev,
        ...updated,
        handle: res.cleanHandle!,
      }));
      const fresh = await fetchCommunityProfilesFromSupabase();
      if (fresh.length) setCommunityArtists(fresh);
      return { success: true };
    }

    return { success: false, error: res.error || "No se pudo guardar el perfil." };
  };

  const navigate = (nextTab: ScreenTab) => {
    sfx.nav();
    setTab(nextTab);
    setShowLanding(false);
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (typeof window !== "undefined") {
      const pathToTab: Record<ScreenTab, string> = {
        inicio: "/",
        biblioteca: "/library",
        subir: "/upload",
        perfil: "/profile",
        "crear-proyecto": "/create",
      };
      const cleanPath = pathToTab[nextTab] || "/";
      window.history.pushState({ tab: nextTab }, "", cleanPath);
    }
  };

  const navigateToProject = (projId: string) => {
    if (isGuestRef.current) {
      setGuestCta("Suscribite para abrir los proyectos completos.");
      return;
    }
    sfx.open();
    setSelectedProjectId(projId);
    setLibrarySubTab("proyectos");
    setInsideCubeOpen(true);
    navigate("biblioteca");
  };

  const DEMO_IDS = new Set(DEMO_PROJECTS.map((d) => d.id));
  const isDemoProject = (p?: Project | null) => Boolean(p && DEMO_IDS.has(p.id) && !p.artistId?.match(/^[0-9a-f-]{36}$/i));
  /** Busca el perfil real de un artista por nombre o @handle (usuarios suscritos) */
  const findArtistProfile = (nameOrHandle: string): ArtistProfile | null => {
    const clean = (nameOrHandle || "").trim().toLowerCase().replace(/^@/, "");
    if (!clean) return null;
    const pool = [meProfile, ...communityArtists].filter((a) => a && a.id);
    return (
      pool.find((a) => (a.handle || "").toLowerCase().replace(/^@/, "") === clean) ||
      pool.find((a) => (a.name || "").toLowerCase() === clean) ||
      null
    );
  };
  const profileReturnPathRef = useRef<string | null>(null);
  const handleSlug = (h: string) => "@" + (h || "").replace(/^@+/, "");
  const openArtistProfile = (a: ArtistProfile) => {
    sfx.open();
    // URL compartible: eltablero.blog/@handle
    try {
      if (a.handle && !(meProfile.id && a.id === meProfile.id)) {
        if (!window.location.pathname.startsWith("/@")) profileReturnPathRef.current = window.location.pathname + window.location.search;
        window.history.pushState({ artist: a.id }, "", `/${handleSlug(a.handle)}`);
      }
    } catch {}
    if (meProfile.id && a.id === meProfile.id) {
      setViewingArtist(null);
      setPlayerExpanded(false);
      navigate("perfil");
      return;
    }
    setPlayerExpanded(false);
    setViewingArtist(a);
  };

  const loadSocial = (userId?: string) => {
    if (!userId) return;
    void fetchSocialLists(userId).then((l) => {
      if (l) setSocialByUser((prev) => ({ ...prev, [userId]: l }));
    });
  };
  useEffect(() => {
    if (viewingArtist?.id) loadSocial(viewingArtist.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewingArtist?.id]);
  useEffect(() => {
    if (googleConnected && meProfile.id) loadSocial(meProfile.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleConnected, meProfile.id]);
  /** Relación con otra persona según MIS listas (de otros solo se ven sus amigos):
   *  iFollow = le mandé solicitud (o somos amigos) · followsMe = me mandó (o somos amigos) */
  const relationWith = (otherId: string) => {
    const l = meProfile.id ? socialByUser[meProfile.id] : undefined;
    if (!l) return { iFollow: false, followsMe: false, known: false };
    const amigo = l.amigos.some((p) => p.userId === otherId);
    return {
      iFollow: amigo || l.seguidos.some((p) => p.userId === otherId),
      followsMe: amigo || l.seguidores.some((p) => p.userId === otherId),
      known: true,
    };
  };

  /** Amigos: agregar / aceptar (enviar la vuelta), cancelar, rechazar o eliminar */
  const friendAction = async (otherId: string, action: "add" | "cancel" | "reject" | "remove", otherName = "") => {
    if (!meProfile.id || followBusy) return;
    if (action === "remove" && !window.confirm(`¿Eliminar a ${otherName || "esta persona"} de tus amigos?`)) return;
    if (action === "cancel" && !window.confirm("¿Cancelar la solicitud de amistad?")) return;
    setFollowBusy(true);
    sfx.tap();
    const ok =
      action === "add"
        ? await setFollowing(meProfile.id, otherId, true)
        : action === "cancel"
          ? await setFollowing(meProfile.id, otherId, false)
          : action === "reject"
            ? await rejectFriendRequest(meProfile.id, otherId)
            : await removeFriend(meProfile.id, otherId);
    setFollowBusy(false);
    if (ok) {
      if (action === "add") sfx.pop();
      loadSocial(otherId);
      loadSocial(meProfile.id);
    }
    return ok;
  };
  const openRequestsSheet = () => {
    const mine = socialByUser[meProfile.id];
    if (!mine) return;
    sfx.open();
    setSocialSheet({ title: "Solicitudes de amistad", people: mine.seguidores, mode: "requests", sent: mine.seguidos });
  };
  // La hoja de solicitudes se actualiza sola cuando cambian las listas
  useEffect(() => {
    if (socialSheet?.mode !== "requests") return;
    const mine = socialByUser[meProfile.id];
    if (mine) setSocialSheet((s) => (s && s.mode === "requests" ? { ...s, people: mine.seguidores, sent: mine.seguidos } : s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socialByUser[meProfile.id]]);
  const openSocialSheet = (title: string, people: { userId: string; handle: string; name: string; avatarUrl?: string }[]) => {
    sfx.open();
    setSocialSheet({ title, people });
  };

  const closeArtistProfile = () => {
    setViewingArtist(null);
    try {
      if (window.location.pathname.startsWith("/@")) {
        window.history.replaceState(null, "", profileReturnPathRef.current || "/");
      }
    } catch {}
    profileReturnPathRef.current = null;
  };

  // Entrar por eltablero.blog/@handle (o volver atrás con el navegador)
  const pendingProfileHandleRef = useRef<string | null>(
    typeof window !== "undefined" && /^\/@[^/]+$/.test(window.location.pathname)
      ? decodeURIComponent(window.location.pathname.slice(2))
      : null
  );
  // Sin cuenta: entrar al modo explorar para poder ver el perfil
  useEffect(() => {
    if (pendingProfileHandleRef.current && authChecked && !googleConnected && !guestMode) setGuestMode(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authChecked, googleConnected]);
  useEffect(() => {
    const h = pendingProfileHandleRef.current;
    if (!h) return;
    const prof = findArtistProfile(h);
    if (!prof) return; // todavía no cargaron los perfiles: se reintenta cuando lleguen
    pendingProfileHandleRef.current = null;
    if (isGuestRef.current || !googleConnected) {
      setGuestArtist(prof);
      return;
    }
    if (meProfile.id && prof.id === meProfile.id) {
      window.history.replaceState(null, "", "/profile");
      navigate("perfil");
      return;
    }
    setViewingArtist(prof);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityArtists, meProfile.id, googleConnected, guestMode]);
  useEffect(() => {
    const onPop = () => {
      if (!window.location.pathname.startsWith("/@")) setViewingArtist(null);
      else {
        const prof = findArtistProfile(decodeURIComponent(window.location.pathname.slice(2)));
        if (prof) setViewingArtist(prof);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityArtists, meProfile.id]);

  const navigateToArtist = (artistName: string) => {
    sfx.tap();
    const clean = (artistName || "").trim().toLowerCase();
    // Sin suscripción: se abre el perfil del artista en modo explorar
    if (isGuestRef.current) {
      const prof = [...communityArtists, ...SCENE_ARTISTS].find(
        (a) => a.name.toLowerCase() === clean || a.handle.toLowerCase().replace("@", "") === clean.replace("@", "")
      );
      if (prof) setGuestArtist(prof);
      else setGuestCta("Suscribite para ver los perfiles completos de la escena.");
      return;
    }
    // Varios artistas ("poyo · dorkke" / "poyo, dorkke"): se toma el primero que tenga perfil
    const names = (artistName || "").split(/\s*(?:·|,|&| x | feat\. )\s*/i).filter(Boolean);
    for (const n of names) {
      const prof = findArtistProfile(n);
      if (prof) {
        openArtistProfile(prof);
        return;
      }
    }
    const isMe =
      clean === "poyo" ||
      clean.includes("poyo") ||
      (meProfile.name && clean.includes(meProfile.name.toLowerCase())) ||
      (meProfile.handle && clean.includes(meProfile.handle.toLowerCase().replace("@", "")));

    if (isMe) {
      navigate("perfil");
      return;
    }

    const allList = [...boardProjects, ...DEMO_PROJECTS];
    const matchProj = allList.find(
      (p) =>
        p.artist?.toLowerCase().includes(clean) ||
        p.artistId?.toLowerCase() === clean ||
        p.tracks.some((t) => t.artist?.toLowerCase().includes(clean))
    );

    // Si tiene link de Spotify (artistas que todavía no están en el foro), abrir su Spotify directo
    if (matchProj?.spotifyUrl) {
      window.open(matchProj.spotifyUrl, "_blank", "noopener,noreferrer");
      return;
    }

    if (matchProj) {
      setSelectedProjectId(matchProj.id);
      setInsideCubeOpen(true);
      navigate("biblioteca");
    } else {
      navigate("perfil");
    }
  };

  const activeIsMine = Boolean(activeProject && meProfile.id && activeProject.artistId === meProfile.id);
  // Descargar: solo dueño, coautores y "Puede editar" (del proyecto o del track). "Solo escuchar" = escuchar, nada más.
  const canDownloadTrack = (projectId: string | null | undefined, trackId?: string) => {
    if (trackId && trackInvites[trackId] === "edit") return true;
    if (!projectId) return false;
    if (projectInvites[projectId] === "edit") return true;
    const owner = projects.find((p) => p.id === projectId)?.artistId;
    return Boolean(meProfile.id && owner === meProfile.id);
  };
  const activeInviteRole: ProjectInviteRole | null = activeProject ? projectInvites[activeProject.id] || null : null;
  const canEditActive = Boolean(activeProject && (activeIsMine || activeInviteRole === "edit"));
  const myProjects = projects.filter(
    (p) => (meProfile.id && p.artistId === meProfile.id) || Boolean(projectInvites[p.id])
  );

  // Tracks viejos subidos en WAV/AIFF/FLAC → MP3 de 192 kbps por detrás (solo en compu, uno por vez):
  // así se escuchan bien con mala señal; el original queda para descargar
  const audioOptRunningRef = useRef(false);
  const audioOptBlockedRef = useRef(false);
  const [audioOptTick, setAudioOptTick] = useState(0);
  useEffect(() => {
    if (!cloudReady || !googleConnected || !meProfile.id) return;
    if (audioOptRunningRef.current || audioOptBlockedRef.current) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    let skip: string[] = [];
    try {
      skip = JSON.parse(localStorage.getItem("eltablero_audio_opt_skip") || "[]");
    } catch {}
    const target = projects
      .filter((p) => meProfile.id && p.artistId === meProfile.id)
      .flatMap((p) => p.tracks)
      // El audio puede estar en el track o en el mapa que se llena después de cargar (la lista de la nube no lo trae)
      .map((t) => ({ ...t, customAudioUrl: t.customAudioUrl || customAudioMap[t.id] }))
      .find((t) => t.id !== currentTrack.id && isLosslessAudioUrl(t.customAudioUrl) && !skip.includes(t.id));
    if (!target) return;
    const timer = window.setTimeout(async () => {
      if (audioOptRunningRef.current) return;
      audioOptRunningRef.current = true;
      const oldUrl = target.customAudioUrl as string;
      const r = await optimizeExistingTrackAudio(target.id, oldUrl);
      if (r === "no-column") {
        audioOptBlockedRef.current = true; // falta correr la migración: no insistir
      } else if (!r) {
        try {
          localStorage.setItem("eltablero_audio_opt_skip", JSON.stringify([...skip, target.id]));
        } catch {}
      } else {
        const swap = (t: Track) => (t.id === target.id && (t.customAudioUrl === oldUrl || !t.customAudioUrl) ? { ...t, customAudioUrl: r } : t);
        setProjects((prev) => prev.map((p) => ({ ...p, tracks: p.tracks.map(swap) })));
        setCustomAudioMap((prev) => (prev[target.id] ? { ...prev, [target.id]: r } : prev));
      }
      audioOptRunningRef.current = false;
      setAudioOptTick((n) => n + 1);
    }, 6000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudReady, googleConnected, meProfile.id, projects, customAudioMap, audioOptTick, currentTrack.id]);

  // Proyectos ordenados por lo más nuevo que se va subiendo en tiempo real (excluyendo proyectos privados)
  const userProjectsRecent = [...projects]
    .filter((p) => p.visibility !== "private" && p.status !== "Privado")
    .sort((a, b) => {
      const tA = new Date(a.createdAt || 0).getTime();
      const tB = new Date(b.createdAt || 0).getTime();
      return tB - tA;
    });

  // board. Inicio muestra lo que se va subiendo en tiempo real + catálogo base curado (exclusivamente proyectos públicos)
  // Un proyecto recién creado sin tracks no entra en la rotación hasta que tenga al menos 1 tema
  const rotationUserProjects = userProjectsRecent.filter((p) => p.tracks.length > 0);
  const boardProjects: Project[] = [
    ...rotationUserProjects,
    ...DEMO_PROJECTS.filter(
      (d) =>
        d.visibility !== "private" &&
        d.status !== "Privado" &&
        !rotationUserProjects.some(
          (p) =>
            p.id.toLowerCase() === d.id.toLowerCase() ||
            p.title.trim().toLowerCase() === d.title.trim().toLowerCase()
        )
    ),
  ];
  // Tablero: vista de proyectos (collage curado) o de canciones (ranking diario de las 18:00)
  const [boardView, setBoardView] = useState<"proyectos" | "canciones">("proyectos");
  const [boardReload, setBoardReload] = useState(0);
  useEffect(() => {
    try {
      const v = localStorage.getItem("eltablero_board_view");
      if (v === "canciones" || v === "proyectos") setBoardView(v);
    } catch {}
  }, []);
  const pickBoardView = (v: "proyectos" | "canciones") => {
    sfx.tap();
    setBoardView(v);
    try {
      localStorage.setItem("eltablero_board_view", v);
    } catch {}
  };
  const bumpBoard = useCallback(() => setBoardReload((n) => n + 1), []);
  const playFromBoard = (rows: BoardTrack[], index: number) => {
    const items = rows
      .map((r) => findTrackAnywhere(r.track_id, r.project_id))
      .filter((x): x is { track: Track; project: Project } => Boolean(x))
      .map((x) => ({ track: x.track, project: x.project }));
    const clicked = rows[index];
    const entry = items.find((e) => e.track.id === clicked.track_id);
    if (!entry) {
      // proyecto que esta sesión todavía no cargó: abrir su página
      window.location.href = `/project/${clicked.project_id}`;
      return;
    }
    playFromContext({ label: "El tablero", items }, entry, false);
  };
  // Contadores de la lista "Lo último subido"
  const homeTrackIdsKey = boardProjects.flatMap((p) => p.tracks.map((t) => t.id)).slice(0, 10).join(",");
  useEffect(() => {
    if (homeTrackIdsKey) void loadPlayCounts(homeTrackIdsKey.split(","));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeTrackIdsKey]);
  const allAccessibleProjects: Project[] = [
    ...projects,
    ...DEMO_PROJECTS.filter(
      (d) =>
        !projects.some(
          (p) =>
            p.id.toLowerCase() === d.id.toLowerCase() ||
            p.title.trim().toLowerCase() === d.title.trim().toLowerCase()
        )
    ),
  ];
  const invitingProject: Project | null = invitingProjectId
    ? allAccessibleProjects.find((p) => p.id === invitingProjectId) || null
    : null;

  // Artistas en board.: ÚNICAMENTE las personas reales que se van logueando / registrando (excluyendo a Jaime Martinez)
  const loggedInArtists = communityArtists.filter((ca) => {
    const h = (ca.handle || "").toLowerCase();
    const n = (ca.name || "").toLowerCase();
    return !h.includes("jm2100553") && !n.includes("jaime martinez") && ca.accountType !== "oyente";
  });

  const allArtists = [
    ...(meProfile.id &&
    meProfile.accountType !== "oyente" &&
    !loggedInArtists.some((a) => a.id === meProfile.id || a.handle === meProfile.handle)
      ? [meProfile]
      : []),
    ...loggedInArtists,
  ];
  const sortedArtists = allArtists
    .map((a) => {
      const owned = boardProjects.filter(
        (p) => p.artistId === a.id || p.artist.toLowerCase().includes(a.name.toLowerCase())
      );
      return {
        artist: a,
        owned,
        trackCount: owned.reduce((acc, p) => acc + p.tracks.length, 0) || a.tracksCount || 0,
      };
    })
    .sort((x, y) =>
      artistSort === "populares"
        ? (y.trackCount + y.owned.length * 3) - (x.trackCount + x.owned.length * 3)
        : (y.artist.createdAt || "").localeCompare(x.artist.createdAt || "")
    );
  const savedProjectsList = allAccessibleProjects.filter((p) => savedProjectIds.includes(p.id));
  const filteredProducerDrops =
    producerFilter === "Todos"
      ? producerDrops
      : producerDrops.filter((d) => d.kind === producerFilter);

  const findProjectById = (id: string): Project | undefined => {
    const clean = id.toLowerCase().replace(/^proj-/, "");
    return (
      projects.find(
        (p) =>
          p.id.toLowerCase() === id.toLowerCase() ||
          p.id.toLowerCase() === clean ||
          p.id.toLowerCase() === `proj-${clean}` ||
          p.title.toLowerCase().replace(/[^a-z0-9]/g, "").includes(clean.replace(/[^a-z0-9]/g, ""))
      ) ||
      DEMO_PROJECTS.find(
        (p) =>
          p.id.toLowerCase() === id.toLowerCase() ||
          p.id.toLowerCase() === clean ||
          p.id.toLowerCase() === `proj-${clean}` ||
          p.title.toLowerCase().replace(/[^a-z0-9]/g, "").includes(clean.replace(/[^a-z0-9]/g, ""))
      )
    );
  };

  // Click en un proyecto del tablero: abre su Spotify; si no tiene link, lo reproduce
  // Lugares del tablero que ya tienen su proyecto real subido a El tablero: se escucha adentro de la app
  // (en vez del demo con link a Spotify). Se busca por nombre exacto y dueño.
  const BOARD_REAL: Record<string, { title: string; ownerId: string }> = {
    chickennugget: { title: "chickennugget", ownerId: "927df5ff-0c13-4088-abc7-52dbf9dbd41b" },
  };
  const findRealBoardProject = (key: string): Project | undefined => {
    const want = BOARD_REAL[key];
    if (!want) return undefined;
    const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
    return projects.find(
      (p) =>
        !DEMO_IDS.has(p.id) &&
        norm(p.title) === want.title &&
        p.artistId === want.ownerId &&
        p.visibility === "public" && // REGLA: al tablero solo van proyectos en Público
        p.tracks.length > 0
    );
  };
  const openBoardProject = (p?: Project) => {
    if (!p) return;
    sfx.tap();
    // El lugar del tablero se identifica por el demo (la búsqueda por nombre puede traer cualquier copia)
    const norm = (t: string) => (t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const demo = DEMO_PROJECTS.find((d) => d.id === p.id) || DEMO_PROJECTS.find((d) => norm(d.title) === norm(p.title));
    const real = findRealBoardProject(demo?.id || p.id);
    if (real) {
      // Proyecto real y público en El tablero: arranca el primer track y se abre adentro de la app
      playTrack(real.tracks[0], real, false);
      if (!isGuestRef.current) navigateToProject(real.id);
      return;
    }
    // Sin proyecto real: SIEMPRE a Spotify. Nunca reproducir los tracks de ejemplo (beat de relleno)
    const url = demo?.spotifyUrl || p.spotifyUrl;
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  // ---- Carpetas de la Biblioteca (arrastrar en la vista de tapas; se ven también en la rueda) ----
  // Son de CADA usuario: sirven para cualquier proyecto de su Biblioteca (propios, compartidos, guardados)
  const setProjectsFolder = (ids: string[], folderId: string | null) => {
    if (!meProfile.id) return;
    setFolderOf((prev) => {
      const next = { ...prev };
      ids.forEach((id) => {
        if (folderId) next[id] = folderId;
        else delete next[id];
      });
      return next;
    });
    ids.forEach((id) => void setProjectFolderInDb(meProfile.id, id, folderId));
  };
  const handleFolderDrop = async (projectId: string, target: { kind: "project" | "folder" | "out"; id?: string }) => {
    if (!meProfile.id || !projectFolders) return;
    if (target.kind === "folder" && target.id) {
      sfx.drop();
      setProjectsFolder([projectId], target.id);
      return;
    }
    if (target.kind === "out") {
      sfx.drop();
      setProjectsFolder([projectId], null);
      return;
    }
    if (target.kind === "project" && target.id) {
      const existing = folderOf[target.id];
      if (existing && projectFolders.some((f) => f.id === existing)) {
        sfx.drop();
        setProjectsFolder([projectId], existing);
        return;
      }
      const folder = await createProjectFolder(meProfile.id);
      if (!folder) return;
      sfx.drop();
      setProjectFolders((prev) => [...(prev || []), folder]);
      setProjectsFolder([target.id, projectId], folder.id);
    }
  };
  const handleRenameFolder = (folderId: string, title: string) => {
    setProjectFolders((prev) => (prev || []).map((f) => (f.id === folderId ? { ...f, title } : f)));
    void renameProjectFolder(folderId, title);
  };
  const handleUngroupFolder = (folderId: string) => {
    setFolderOf((prev) => Object.fromEntries(Object.entries(prev).filter(([, f]) => f !== folderId)));
    setProjectFolders((prev) => (prev || []).filter((f) => f.id !== folderId));
    void deleteProjectFolder(folderId); // en la base, los ítems de la carpeta se borran solos (on delete cascade)
  };

  /** Lugar del tablero ligado a un proyecto real por id: lo reproduce y lo abre; si todavía no está
   *  cargado (o es invitado), abre el perfil del artista. Siempre adentro de la app. */
  const openRealBoardProject = (projectId: string, artistHandle: string) => {
    sfx.tap();
    // REGLA: al tablero solo van proyectos en Público
    const real = projects.find((p) => p.id === projectId && p.visibility === "public" && p.tracks.length > 0);
    if (real) {
      playTrack(real.tracks[0], real, false);
      if (!isGuestRef.current) navigateToProject(real.id);
      return;
    }
    const prof = findArtistProfile(artistHandle);
    if (prof) openArtistProfile(prof);
  };

  const isGuest = !googleConnected && guestMode && !hasGuestInviteAccessEarly();
  // Abierto desde el favorito "Llevar a El tablero" de [untitled]: importador en modo recibir
  useEffect(() => {
    if (!googleConnected || !meProfile.id || isGuest) return;
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("import") !== "untitled") return;
      setImportRemote(true);
      setImportOpen(true);
      window.history.replaceState(null, "", window.location.pathname);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleConnected, meProfile.id]);
  isGuestRef.current = isGuest;
  guestPreviewEndRef.current = () => {
    if (!isPlaying) return;
    setIsPlaying(false);
    sfx.pause();
    sfx.pauseGroove();
    setGuestCta("Escuchaste los primeros 25 segundos. Suscribite para escuchar los tracks completos.");
  };
  const openSubscribe = () => {
    setGuestCta(null);
    setGuestArtist(null);
    if (isPlaying) {
      setIsPlaying(false);
      sfx.pause();
      sfx.pauseGroove();
    }
    setGuestMode(false);
    setLandingAutoSubscribe(true);
  };
  // En modo explorar solo existe Inicio (cualquier navegación interna vuelve acá)
  useEffect(() => {
    if (isGuest && tab !== "inicio") {
      setTab("inicio");
      setInsideCubeOpen(false);
      setGuestCta("Suscribite para entrar a la Biblioteca, los proyectos y tu perfil.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGuest, tab]);

  // Datos públicos para explorar sin cuenta (proyectos públicos y perfiles)
  useEffect(() => {
    if (!isGuest) return;
    let alive = true;
    void Promise.all([fetchUserProjectsFromSupabase(), fetchCommunityProfilesFromSupabase()]).then(([projs, profs]) => {
      if (!alive) return;
      if (projs) setProjects(projs.filter((p) => p.visibility === "public"));
      if (profs && profs.length) setCommunityArtists(profs);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGuest]);

  // Red de seguridad: con sesión, si la lista de artistas quedó vacía (o solo con vos) porque el servidor falló
  // un instante, se vuelve a pedir a los pocos segundos y cada vez que volvés a la app.
  const fewArtists = communityArtists.length <= 1;
  useEffect(() => {
    if (isGuest || !googleConnected || !fewArtists) return;
    let alive = true;
    const refetch = () =>
      void fetchCommunityProfilesFromSupabase().then((profs) => {
        if (alive && profs.length > 1) setCommunityArtists(profs);
      });
    const t = window.setTimeout(refetch, 4000);
    const onVis = () => document.visibilityState === "visible" && refetch();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      window.clearTimeout(t);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGuest, googleConnected, fewArtists]);

  // Sincronización con la nube (tabla track_likes): se mezclan los de la nube con los de este dispositivo
  const likesCloudRef = useRef<"unknown" | "on" | "off">("unknown");
  useEffect(() => {
    if (!googleConnected || !meProfile.id) return;
    let alive = true;
    (async () => {
      const { data, error } = await supabase
        .from("track_likes")
        .select("track_id")
        .eq("user_id", meProfile.id)
        .order("created_at", { ascending: true });
      if (!alive) return;
      if (error) {
        likesCloudRef.current = "off"; // tabla todavía no creada: quedan solo en el dispositivo
        return;
      }
      likesCloudRef.current = "on";
      const cloud = (data || []).map((r: { track_id: string }) => r.track_id);
      setLikedTrackIds((local) => {
        const merged = Array.from(new Set([...cloud, ...local]));
        const missing = local.filter((id) => !cloud.includes(id));
        if (missing.length) {
          // OJO: los pedidos de Supabase solo salen si alguien espera la respuesta (.then / await)
          void supabase
            .from("track_likes")
            .upsert(missing.map((track_id) => ({ user_id: meProfile.id, track_id })), { onConflict: "user_id,track_id", ignoreDuplicates: true })
            .then(() => {});
        }
        return merged;
      });
    })();
    return () => {
      alive = false;
    };
  }, [googleConnected, meProfile.id]);
  const toggleLike = (trackId: string) => {
    setLikedTrackIds((prev) => {
      const liked = prev.includes(trackId);
      if (googleConnected && meProfile.id && likesCloudRef.current !== "off") {
        if (liked) {
          void supabase.from("track_likes").delete().eq("user_id", meProfile.id).eq("track_id", trackId).then(() => {});
        } else {
          void supabase
            .from("track_likes")
            .upsert({ user_id: meProfile.id, track_id: trackId }, { onConflict: "user_id,track_id", ignoreDuplicates: true })
            .then(() => {});
        }
      }
      return liked ? prev.filter((x) => x !== trackId) : [...prev, trackId];
    });
  };
  // Coautores: se suman al nombre del proyecto ("poyo · dorkke") y el proyecto aparece en los dos perfiles
  const projectUuidKey = projects
    .map((p) => p.id)
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
    .join("|");
  const [coauthorsRefresh, setCoauthorsRefresh] = useState(0);
  useEffect(() => {
    if (!projectUuidKey) return;
    let alive = true;
    void fetchCoauthors(projectUuidKey.split("|")).then((map) => {
      if (!alive || !map) return;
      setProjects((prev) =>
        prev.map((p) => {
          const next = map[p.id] || [];
          const cur = p.coauthors || [];
          if (cur.join("|") === next.join("|")) return p;
          const updated = { ...p, coauthors: next };
          // no disparar un guardado en la nube por esto
          if (syncedSigRef.current[p.id] === JSON.stringify(p)) syncedSigRef.current[p.id] = JSON.stringify(updated);
          return updated;
        })
      );
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectUuidKey, coauthorsRefresh]);

  // (definido acá para poder usarlo antes del early-return de la landing)
  function hasGuestInviteAccessEarly() {
    return Boolean(selectedProjectId && projectInvites[selectedProjectId]);
  }
  // Deslizar hacia abajo el reproductor grande para achicarlo al mini (como Spotify / [untitled])
  const playerDragControls = useDragControls();
  const playerDragY = useMotionValue(0);
  const playerDragScale = useTransform(playerDragY, [0, 400], [1, 0.92]);
  const playerDragRadius = useTransform(playerDragY, [0, 160], [0, 32]);
  const startPlayerSwipe = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    // No robar el gesto a sliders, campos de texto ni listas que scrollean (cola, letras)
    if (
      t.closest(
        'button, a, label, [role="button"], input, textarea, select, [contenteditable="true"], .spotify-queue-drawer, .spotify-options-sheet, .spotify-sheet-list, .queue-section, [data-no-swipe]'
      )
    )
      return;
    const scroller = t.closest("[data-scroll], .perf-scroll") as HTMLElement | null;
    if (scroller && scroller.scrollTop > 0) return;
    playerDragControls.start(e);
  };

  const togglePlayerOnlyMode = () => {
    const next = !playerOnlyMode;
    setPlayerOnlyMode(next);
    try {
      localStorage.setItem("eltablero_player_mode", next ? "1" : "0");
    } catch {}
    if (next) {
      sfx.open();
      if (tab !== "biblioteca" && tab !== "perfil") {
        setInsideCubeOpen(false);
        navigate("biblioteca");
      }
    } else {
      sfx.close();
    }
  };

  // Si quedó activado el modo reproductor, nunca mostrar Inicio/Subir: se abre en la Biblioteca
  useEffect(() => {
    if (playerOnlyMode && (tab === "inicio" || tab === "subir")) navigate("biblioteca");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerOnlyMode, tab]);

  const hasGuestInviteAccess = Boolean(selectedProjectId && projectInvites[selectedProjectId]);

  if (!authChecked) return <div className="auth-splash" aria-hidden />;
  if (onboarding) {
    return (
      <OnboardingScreen
        userId={onboarding.user.id}
        onSubmit={handleCompleteOnboarding}
        onCancel={() => {
          setOnboarding(null);
          setGoogleConnected(false);
          setShowLanding(true);
          void supabase.auth.signOut({ scope: "local" });
        }}
      />
    );
  }
  if (!googleConnected && !hasGuestInviteAccess && !guestMode) {
    return (
      <>
        <LandingScene
          autoOpenSubscribe={landingAutoSubscribe}
          prefilledInvite={welcomeInvite}
          inviteLinkError={inviteLinkError}
          onEnterAsGuest={() => {
            setLandingAutoSubscribe(false);
            setGuestMode(true);
            setTab("inicio");
          }}
          onOpenGoogleAuth={() => setAuthModalOpen(true)}
        />
        {verifyingAccount && (
          <div className="verifying-pill" role="status" aria-live="polite">
            <span className="upload-pill-spin" aria-hidden /> Verificando tu cuenta…
          </div>
        )}
        <AnimatePresence>
          {authModalOpen && (
            <GoogleAuthModal
              profile={meProfile}
              connected={false}
              onClose={() => setAuthModalOpen(false)}
              onSaveProfile={handleSaveProfileAndHandle}
              onSignOut={() => setAuthModalOpen(false)}
            />
          )}
        </AnimatePresence>
      </>
    );
  }

  return (
    <div className="apple-shell">
      <div className="paper-grain" aria-hidden />

      {/* Top Navigation Bar */}
      <header className={`ios-navbar ${playerOnlyMode ? "is-player-mode" : ""}`}>
        <button
          type="button"
          className="ios-brand-title"
          onMouseEnter={() => sfx.hover()}
          onClick={() => navigate(playerOnlyMode ? "biblioteca" : "inicio")}
        >
          <span className="brand-dot" />
          <strong>El tablero.</strong>
        </button>

        <nav className="ios-seg-control" aria-label="Navegación principal">
          {(
            (playerOnlyMode
              ? [
                  ["biblioteca", meProfile.accountType === "oyente" ? "Guardados" : "Biblioteca"],
                  ["perfil", googleConnected ? meProfile.handle : "Suscribirme"],
                ]
              : meProfile.accountType === "oyente"
              ? [
                  ["inicio", "Inicio"],
                  ["biblioteca", "Guardados"],
                  ["perfil", googleConnected ? meProfile.handle : "Suscribirme"],
                ]
              : [
                  ["inicio", "Inicio"],
                  ["subir", "Subir"],
                  ["biblioteca", "Biblioteca"],
                  ["perfil", googleConnected ? meProfile.handle : "Suscribirme"],
                ]) as [ScreenTab, string][]
          ).map(([id, label]) => {
            const isActive =
              tab === id || (id === "biblioteca" && tab === "crear-proyecto");
            return (
              <button
                key={id}
                type="button"
                className={isActive ? "active" : ""}
                onMouseEnter={() => sfx.hover()}
                onClick={() => {
                  if (isGuest && id !== "inicio") {
                    sfx.tap();
                    if (id === "perfil") openSubscribe();
                    else setGuestCta(id === "subir" ? "Suscribite para subir tus proyectos y tracks." : "Suscribite para tener tu Biblioteca.");
                    return;
                  }
                  if (id === "biblioteca") {
                    setInsideCubeOpen(false);
                    if (meProfile.accountType === "oyente") setLibrarySubTab("guardados");
                  }
                  navigate(id);
                }}
              >
                {isActive && (
                  <motion.span
                    layoutId="iosSegPill"
                    className="seg-pill-bg"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  />
                )}
                <span className="seg-label">{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="ios-nav-right">
          {/* Modo reproductor: solo Biblioteca + reproductor */}
          {!isGuest && (
          <button
            type="button"
            className={`ios-icon-btn player-mode-btn ${playerOnlyMode ? "is-on" : ""}`}
            onMouseEnter={() => sfx.hover()}
            onClick={togglePlayerOnlyMode}
            title={playerOnlyMode ? "Volver a la vista normal" : "Modo reproductor (solo biblioteca y música)"}
            aria-label={playerOnlyMode ? "Volver a la vista normal" : "Activar modo reproductor"}
            aria-pressed={playerOnlyMode}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9.5" />
              <path d="M10 8.6v6.8l5.4-3.4z" fill="currentColor" stroke="none" />
            </svg>
          </button>
          )}

          {/* Theme Toggle Button (Dark / Light) */}
          <button
            type="button"
            className="ios-icon-btn theme-toggle-btn"
            onMouseEnter={() => sfx.hover()}
            onClick={toggleTheme}
            title={theme === "dark" ? "Cambiar a Modo Claro" : "Cambiar a Modo Oscuro"}
            aria-label="Alternar modo oscuro / claro"
          >
            {theme === "dark" ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="5" />
                <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>

          {!isGuest && googleConnected && meProfile.id && (
            <button
              type="button"
              className={`ios-icon-btn dm-btn ${dm.unread > 0 ? "has-unread" : ""}`}
              aria-label={dm.unread ? `Mensajes (${dm.unread} sin leer)` : "Mensajes"}
              title="Mensajes"
              onClick={() => {
                sfx.open();
                setDmOpen(true);
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
              {dm.unread > 0 && <span className="notif-badge">{dm.unread > 9 ? "9+" : dm.unread}</span>}
            </button>
          )}
          {!isGuest && googleConnected && meProfile.id && (
            <button
              type="button"
              className={`ios-icon-btn friends-btn ${friendsOpen ? "is-on" : ""}`}
              aria-label="Actividad de amigos"
              title="Actividad de amigos"
              onClick={() => {
                sfx.tap();
                toggleFriends();
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><circle cx="17.5" cy="9" r="2.4" /><path d="M16.5 14.6c2.6.2 4.5 2 4.5 4.9" /></svg>
            </button>
          )}
          {!isGuest && googleConnected && meProfile.id && (
            <NotificationBell
              meId={meProfile.id}
              meHandle={meProfile.handle}
              onOpenActor={(n) => {
                const prof = findArtistProfile(n.handle);
                if (prof) openArtistProfile(prof);
              }}
            />
          )}

          <button
            type="button"
            className={`ios-icon-btn nav-account-btn ${googleConnected ? "is-logged" : ""}`}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            onMouseEnter={() => sfx.hover()}
            aria-label={isGuest ? "Suscribirme" : "Ir a mi perfil"}
            onClick={() => {
              sfx.tap();
              if (isGuest) {
                openSubscribe();
                return;
              }
              navigate("perfil");
            }}
          >
            {googleConnected ? (
              <>
                {meProfile.avatarUrl ? (
                  <img decoding="async"
                    src={meProfile.avatarUrl}
                    alt={meProfile.name}
                    style={{ width: 17, height: 17, borderRadius: "50%", objectFit: "cover" }}
                  />
                ) : (
                  <span style={{ width: 17, height: 17, borderRadius: "50%", background: meProfile.color, display: "grid", placeItems: "center", fontSize: 9, color: "#fff", fontWeight: 700 }}>
                    {meProfile.name.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="nav-account-handle">{meProfile.handle}</span>
              </>
            ) : (
              <>
                <GoogleCircleIcon size={14} />
                <span>Suscribirme</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="ios-icon-btn"
            onMouseEnter={() => sfx.hover()}
            onClick={handleToggleMute}
            aria-label={muted ? "Activar sonido" : "Silenciar"}
          >
            {muted ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                <line x1="23" y1="9" x2="17" y2="15"></line>
                <line x1="17" y1="9" x2="23" y2="15"></line>
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
              </svg>
            )}
          </button>
        </div>
      </header>

      <PullToRefresh />
      {pendingUploads > 0 && (
        <div className="upload-pill" role="status" aria-live="polite">
          <span className="upload-pill-spin" aria-hidden />
          Subiendo {pendingUploads} {pendingUploads === 1 ? "archivo" : "archivos"}… no cierres la página
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.main
          key={tab}
          className="ios-main"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* ==================== 1. INICIO ==================== */}
          {tab === "inicio" && (
            <div className="explore-page">
              {!isGuest && (
                <GlobalSearch
                  projects={allAccessibleProjects}
                  likedTrackIds={likedTrackIds}
                  artists={[meProfile, ...communityArtists].filter((x) => x && x.id)}
                  projectTag={(p) =>
                    meProfile.id && p.artistId === meProfile.id
                      ? "Tuyo"
                      : projectInvites[p.id]
                      ? "Compartido"
                      : savedProjectIds.includes(p.id)
                      ? "Guardado"
                      : "Público"
                  }
                  onOpenProject={(p) => navigateToProject(p.id)}
                  onPlayTrack={(t, p) => playTrack(t, p, false)}
                  onOpenArtist={openArtistProfile}
                />
              )}
              <section className="secondstory-strip-card">
                <div className="strip-top-meta">
                  <span className="board-meta-left">
                    <span>EL TABLERO // ESCENA UG</span>
                    <span className="board-view-switch" role="tablist" aria-label="Tipo de vista">
                      <i className={boardView === "proyectos" ? "is-right" : ""} aria-hidden />
                      <button type="button" role="tab" aria-selected={boardView === "canciones"} aria-label="Tracks" className={boardView === "canciones" ? "on" : ""} onClick={() => pickBoardView("canciones")}>
                        Tracks
                      </button>
                      <button type="button" role="tab" aria-selected={boardView === "proyectos"} className={boardView === "proyectos" ? "on" : ""} onClick={() => pickBoardView("proyectos")}>
                        Proyectos
                      </button>
                    </span>
                  </span>
                  <span className="board-meta-right">
                    <BoardCountdown onZero={bumpBoard} />
                    <span className="spine-badge-static">El tablero.</span>
                  </span>
                </div>

                {/* 1º: EL RUIDO EN EL MEDIO DE LA PANTALLA (TIPOGRAFÍA LIMPIA Y UNIFICADA + TAPAS REALES) */}
                <div className={`corecore-stage ${isGuest ? "is-guest-locked" : ""}`}>
                  {isGuest && (
                    <button type="button" className="guest-lock-overlay" onClick={openSubscribe}>
                      <span className="guest-lock-icon" aria-hidden>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                      </span>
                      <b>El tablero es para suscritos</b>
                      <small>Suscribite para ver la escena completa</small>
                      <span className="guest-lock-cta">Suscribirme</span>
                    </button>
                  )}
                  {boardView === "canciones" ? (
                    <TrackBoard
                      currentTrackId={currentTrack.id}
                      isPlaying={isPlaying}
                      playsLabel={playsLabel}
                      onPlay={playFromBoard}
                      onLoaded={(rows) => void loadPlayCounts(rows.map((r) => r.track_id))}
                      reloadKey={boardReload}
                    />
                  ) : (
                  <>
                  <div className="neon-spine" aria-hidden />

                  <div className="Roster-collage">
                    {/* Fila 1: LA PLAGA (eyebags) + blablabla (bbbrvno) */}
                    <div className="collage-line">
                      <span className="cluster-dots">
                        <i style={{ background: "#e11d48" }} />
                        <i style={{ background: "#0284c7" }} />
                        <i style={{ background: "#ca8a04" }} />
                      </span>
                      <span className="pixel-tag coral-badge">MIXTAPE // 01</span>
                      <button
                        type="button"
                        className="collage-item clean-editorial-word"
                        onMouseEnter={() => sfx.hover()}
                        onClick={() => {
                          const p = findProjectById("la-plaga");
                          openBoardProject(p);
                        }}
                      >
                        <img decoding="async"
                          src="/covers/la-plaga.jpg"
                          alt="LA PLAGA"
                          className="collage-cover-thumb"
                        />
                        <span className="roster-word">
                          LA <span className="inline-swatch coral">PLAGA</span>
                        </span>
                        <sup className="sup-tag">mixtape · eyebags</sup>
                      </button>

                      <button
                        type="button"
                        className="collage-item clean-editorial-word"
                        onMouseEnter={() => sfx.hover()}
                        onClick={() => {
                          const p = findProjectById("blablabla");
                          openBoardProject(p);
                        }}
                      >
                        <img decoding="async"
                          src="/covers/blablabla.jpg"
                          alt="blablabla"
                          className="collage-cover-thumb"
                        />
                        <span className="roster-word">
                          bla<span className="inline-swatch red">blabla</span>
                        </span>
                        <sup className="sup-tag">ep · bbbrvno</sup>
                      </button>
                      <span className="cutout-pill">Mendoza</span>
                    </div>

                    {/* Fila 2: PERDÓN LA DEMORA (Tizianolased) */}
                    <div className="collage-line">
                      <button
                        type="button"
                        className="collage-item clean-editorial-word"
                        onMouseEnter={() => sfx.hover()}
                        onClick={() => {
                          const p = findProjectById("perdon-la-demora");
                          openBoardProject(p);
                        }}
                      >
                        <img decoding="async"
                          src="/covers/perdon-la-demora.jpg"
                          alt="PERDÓN LA DEMORA"
                          className="collage-cover-thumb"
                        />
                        <span className="roster-word">
                          PERDÓN <span className="inline-swatch cyan">LA DEMORA</span>
                        </span>
                        <sup className="sup-tag">mixtape · Tizianolased</sup>
                      </button>
                      <span className="cutout-pill dark">8 tracks · 23 min</span>

                      {/* Último lanzamiento de @heyimloudd: proyecto real de El tablero (se escucha en la app).
                          Solo se muestra mientras el proyecto esté en Público. */}
                      {projects.some((p) => p.id === "ee40119d-ecc4-4cf2-908d-8997dbac82ff" && p.visibility === "public") && (
                      <button
                        type="button"
                        className="collage-item clean-editorial-word"
                        onMouseEnter={() => sfx.hover()}
                        onClick={() => openRealBoardProject("ee40119d-ecc4-4cf2-908d-8997dbac82ff", "heyimloudd")}
                      >
                        <img decoding="async"
                          src="/covers/jajajaqlacreo.jpg"
                          alt="jajajaqlacreo"
                          className="collage-cover-thumb"
                        />
                        <span className="roster-word">
                          jajaja<span className="inline-swatch lime">qlacreo</span>
                        </span>
                        <sup className="sup-tag">single · heyimloudd</sup>
                      </button>
                      )}
                    </div>

                    {/* Fila 3: chickenNugget (poyo · dorkke) + ESTO ES ESTAR EN SONIDO (V4lentin0) */}
                    <div className="collage-line">
                      <button
                        type="button"
                        className="collage-item clean-editorial-word"
                        onMouseEnter={() => sfx.hover()}
                        onClick={() => {
                          const p = findProjectById("chickennugget");
                          openBoardProject(p);
                        }}
                      >
                        <img decoding="async"
                          src="/covers/chickennugget.jpg"
                          alt="chickenNugget"
                          className="collage-cover-thumb"
                        />
                        <span className="roster-word">
                          chicken<span className="inline-swatch gold">Nugget</span>
                        </span>
                        <sup className="sup-tag">ep · poyo × dorkke</sup>
                      </button>

                      <button
                        type="button"
                        className="collage-item clean-editorial-word"
                        onMouseEnter={() => sfx.hover()}
                        onClick={() => {
                          const p = findProjectById("esto-es-estar-en-sonido");
                          openBoardProject(p);
                        }}
                      >
                        <img decoding="async"
                          src="/covers/esto-es-estar-en-sonido.jpg"
                          alt="ESTO ES ESTAR EN SONIDO"
                          className="collage-cover-thumb"
                        />
                        <span className="roster-word">
                          <span className="inline-swatch blue">ESTO ES ESTAR</span> EN SONIDO
                        </span>
                        <sup className="sup-tag">lp · V4lentin0</sup>
                      </button>
                    </div>

                    {/* Fila 4: #MA7IAS (Ma7imza) + Love2Hate (Icylucki) + EL DE LA X (Máximo) */}
                    <div className="collage-line">
                      <button
                        type="button"
                        className="collage-item clean-editorial-word"
                        onMouseEnter={() => sfx.hover()}
                        onClick={() => {
                          const p = findProjectById("ma7ias");
                          openBoardProject(p);
                        }}
                      >
                        <img decoding="async"
                          src="/covers/ma7ias.jpg"
                          alt="#MA7IAS"
                          className="collage-cover-thumb"
                        />
                        <span className="roster-word">
                          <span className="inline-swatch lime">#MA7IAS</span>
                        </span>
                        <sup className="sup-tag">lp · Ma7imza</sup>
                      </button>

                      <button
                        type="button"
                        className="collage-item clean-editorial-word"
                        onMouseEnter={() => sfx.hover()}
                        onClick={() => {
                          const p = findProjectById("love2hate");
                          openBoardProject(p);
                        }}
                      >
                        <img decoding="async"
                          src="/covers/love2hate.jpg"
                          alt="Love2Hate"
                          className="collage-cover-thumb"
                        />
                        <span className="roster-word">
                          Love<span className="inline-swatch purple">2Hate</span>
                        </span>
                        <sup className="sup-tag">ep · Icylucki</sup>
                      </button>

                      <button
                        type="button"
                        className="collage-item clean-editorial-word"
                        onMouseEnter={() => sfx.hover()}
                        onClick={() => {
                          const p = findProjectById("amorio-club") || findProjectById("amorio-club-2");
                          openBoardProject(p);
                        }}
                      >
                        <img decoding="async"
                          src="/covers/el-de-la-x.jpg"
                          alt="EL DE LA X"
                          className="collage-cover-thumb"
                        />
                        <span className="roster-word">
                          <span className="inline-swatch red">EL DE LA X</span>
                        </span>
                        <sup className="sup-tag">ep · Máximo</sup>
                      </button>
                    </div>
                  </div>
                  </>
                  )}
                </div>

                {/* 2º: NOMBRE DE LA WEB ("El tablero.") */}
                <div className="secondstory-mega-footer">
                  <p className="micro-editorial-copy">
                    Tus proyectos. Tu identidad. Tu gente. Tu música.
                  </p>
                  <h1 className="mega-display-title">El tablero.</h1>
                </div>

                {/* 3º: TIRA HORIZONTAL DE MINIPORTADAS (con tapas reales y sin scrollbar fantasma) */}
                <div className="filmstrip-row">
                  {boardProjects.map((p, idx) => (
                    <motion.button
                      key={p.id}
                      type="button"
                      whileHover={{ y: -3, scale: 1.01 }}
                      whileTap={{ scale: 0.985 }}
                      className="filmstrip-thumb"
                      onMouseEnter={() => sfx.hover()}
                      onClick={() => {
                        if (isGuest) {
                          setGuestCta("Suscribite para abrir los proyectos completos.");
                          return;
                        }
                        setSelectedProjectId(p.id);
                        setLibrarySubTab("proyectos");
                        setInsideCubeOpen(true);
                        navigate("biblioteca");
                      }}
                    >
                      <div
                        className="filmstrip-art"
                        style={{
                          background: p.coverUrl
                            ? `linear-gradient(180deg, rgba(10,10,14,0.45) 0%, rgba(10,10,14,0.12) 45%, rgba(10,10,14,0.75) 100%), url(${p.coverUrl}) center / cover no-repeat`
                            : `linear-gradient(145deg, ${p.c1} 0%, ${p.c2} 100%)`,
                        }}
                      >
                        <span className="thumb-index">{String(idx + 1).padStart(2, "0")}</span>
                        {!p.coverUrl && (
                          <strong className="thumb-glyph">{p.tracks[0]?.glyph}</strong>
                        )}
                        <small>{p.type} · {p.tracks.length} tracks</small>
                      </div>
                      <div className="filmstrip-caption">
                        <b>{p.title}</b>
                        <span
                          className="track-artist-link-btn"
                          title={`Ver perfil de ${p.artist}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            navigateToArtist(p.artist);
                          }}
                        >
                          {p.artist}
                        </span>
                      </div>
                    </motion.button>
                  ))}
                </div>
              </section>

              {/* Instalar la app (se puede cerrar; vuelve a los 14 días) */}
              {!isGuest && <InstallAppCard />}

              {/* Grilla de proyectos fijados y artistas (Primero) */}
              <section className="explore-bottom-grid">
                <div className="apple-card">
                  <div className="card-head">
                    <span className="mono-tag">PROYECTOS // ROTACIÓN DE EL TABLERO.</span>
                    <h3>Lo último subido & Rotación</h3>
                  </div>
                  <div className="track-list-clean">
                    {(() => {
                      const rows = boardProjects.flatMap((p) => p.tracks.map((t) => ({ track: t, proj: p }))).slice(0, 10);
                      // Fila: los tracks de esta lista que se pueden escuchar acá (sin los de ejemplo que van a Spotify)
                      const homeCtx = {
                        label: "Lo último subido",
                        items: rows
                          .filter(({ track, proj }, i) => !(isGuest && i >= GUEST_FREE_TRACKS) && !(isDemoProject(proj) && !track.customAudioUrl && !customAudioMap[track.id]))
                          .map(({ track, proj }) => ({ track, project: proj })),
                      };
                      return rows.map(({ track, proj }, i) => {
                          const active = currentTrack.id === track.id;
                          const locked = isGuest && i >= GUEST_FREE_TRACKS;
                          return (
                            <div
                              key={track.id}
                              className={`clean-track-row ${active ? "is-playing" : ""} ${locked ? "is-guest-locked" : ""}`}
                              onMouseEnter={() => sfx.hover()}
                              onClick={() => {
                                if (locked) {
                                  setGuestCta(`Suscribite para escuchar los ${boardProjects.reduce((n, pp) => n + pp.tracks.length, 0)} tracks de la escena.`);
                                  return;
                                }
                                // Lanzamientos de ejemplo (sin audio real): directo a Spotify
                                if (isDemoProject(proj) && !track.customAudioUrl && !customAudioMap[track.id]) {
                                  if (proj.spotifyUrl) window.open(proj.spotifyUrl, "_blank", "noopener,noreferrer");
                                  return;
                                }
                                playFromContext(homeCtx, { track, project: proj }, false);
                              }}
                            >
                              <span className="row-num">{String(i + 1).padStart(2, "0")}</span>
                              <div
                                className="row-swatch"
                                style={{
                                  background: proj.coverUrl
                                    ? `linear-gradient(rgba(0,0,0,0.28), rgba(0,0,0,0.28)), url(${proj.coverUrl}) center / cover no-repeat`
                                    : `linear-gradient(135deg, ${track.c1}, ${track.c2})`,
                                }}
                              >
                                {active && isPlaying ? "❚❚" : "▶"}
                              </div>
                              <div className="row-main">
                                <b>{track.title}</b>
                                <span className="row-meta-subline">
                                  <button
                                    type="button"
                                    className="track-artist-link-btn"
                                    title={`Ver perfil de ${track.artist}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigateToArtist(track.artist);
                                    }}
                                  >
                                    {track.artist}
                                  </button>
                                  {track.feat && (
                                    <>
                                      {" feat. "}
                                      <button
                                        type="button"
                                        className="track-artist-link-btn"
                                        title={`Ver perfil de ${track.feat}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          navigateToArtist(track.feat!);
                                        }}
                                      >
                                        {track.feat}
                                      </button>
                                    </>
                                  )}
                                  {" · "}
                                  <button
                                    type="button"
                                    className="track-project-link-btn"
                                    title={`Ir al proyecto ${proj.title}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigateToProject(proj.id);
                                    }}
                                  >
                                    {proj.title}
                                  </button>
                                </span>
                              </div>
                              <div className="row-pills">
                                {playsLabel(track.id) && <span className="meta-chip plays-chip" title="Reproducciones">{playsLabel(track.id)}</span>}
                                <span className="meta-chip">{track.bpm} BPM</span>
                                <span className="meta-chip">{track.key}</span>
                              </div>
                              <div className="row-inline-actions">
                                {proj.spotifyUrl && (
                                  <a
                                    href={proj.spotifyUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="row-snippet-btn spotify-track-link-btn"
                                    title={`Abrir ${proj.title} en Spotify`}
                                    onClick={(e) => e.stopPropagation()}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      padding: "4px 8px",
                                      textDecoration: "none",
                                    }}
                                  >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="#1DB954">
                                      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
                                    </svg>
                                  </a>
                                )}
                                {!isGuest && canDownloadTrack(proj.id, track.id) && (
                                <button
                                  type="button"
                                  className="row-snippet-btn track-download-btn"
                                  title={`Descargar ${track.title}`}
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    sfx.tap();
                                    const url =
                                      track.customAudioUrl ||
                                      customAudioMap[track.id] ||
                                      (await resolveTrackAudioUrl(track.id));
                                    await downloadTrackAudio(track.title, track.artist, await resolveOriginalAudioUrl(track.id, url));
                                  }}
                                >
                                  ⬇
                                </button>
                                )}
                                {((meProfile.id && proj.artistId === meProfile.id) ||
                                  projectInvites[proj.id] === "edit") && (
                                  <>
                                    <button
                                      type="button"
                                      className="row-snippet-btn"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingTrack(track);
                                      }}
                                    >
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      className="trash-icon-btn"
                                      title={`Eliminar track ${track.title}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteTrack(proj.id, track.id);
                                      }}
                                    >
                                      <TrashIcon />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        });
                    })()}
                  </div>
                </div>

                <div className="apple-card">
                  <div className="card-head card-head-with-filter">
                    <div>
                      <span className="mono-tag">ARTISTAS // ROTACIÓN DE EL TABLERO</span>
                      <h3>Artistas en El tablero</h3>
                    </div>
                    <div className="seg-pills artist-sort-pills">
                      {(["recientes", "populares"] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          className={artistSort === k ? "on" : ""}
                          onClick={() => {
                            sfx.tap();
                            setArtistSort(k);
                          }}
                        >
                          {k === "recientes" ? "Recientes" : "En repetición"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="artist-directory-list">
                    {sortedArtists.length > 0 ? (
                      sortedArtists.map(({ artist: a, trackCount }) => (
                        <div
                          key={a.id}
                          className="artist-dir-item"
                          onMouseEnter={() => sfx.hover()}
                          onClick={() => {
                            if (isGuest) {
                              setGuestArtist(a);
                              return;
                            }
                            openArtistProfile(a);
                          }}
                        >
                          <div className="artist-dir-avatar" style={{ background: a.color, overflow: "hidden" }}>
                            {a.avatarUrl ? (
                              <img decoding="async"
                                src={a.avatarUrl}
                                alt={a.name}
                                style={{ width: "100%", height: "100%", objectFit: "cover" }}
                              />
                            ) : (
                              a.name.charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="artist-dir-info">
                            <b>
                              {a.name} <em>{a.handle}</em>
                            </b>
                            <span>{[a.role, a.zone].filter(Boolean).join(" · ")}</span>
                          </div>
                          <div className="artist-dir-stats">
                            <b>{trackCount}</b>
                            <small>tracks</small>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div style={{ padding: "40px 16px", textAlign: "center" }}>
                        <span className="mono-tag" style={{ display: "inline-block", marginBottom: 6 }}>
                          0 ARTISTAS REGISTRADOS
                        </span>
                        <p style={{ color: "var(--ink-secondary)", fontSize: "0.86rem", margin: "4px 0 14px" }}>
                          Todavía no hay nadie suscrito. Suscribite con Google para aparecer acá.
                        </p>
                        <button
                          type="button"
                          className="apple-btn primary"
                          onClick={() => setAuthModalOpen(true)}
                        >
                          Suscribirme con Google
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* ==================== ROTACIÓN DE PRODUCTORES (Abajo de proyectos y artistas) ==================== */}
              <section className={`apple-card producer-drops-section ${isGuest ? "is-guest-locked" : ""}`}>
                {isGuest && (
                  <button type="button" className="guest-lock-overlay compact" onClick={openSubscribe}>
                    <b>Kits y beats para suscritos</b>
                    <span className="guest-lock-cta">Suscribirme</span>
                  </button>
                )}
                <div className="producer-drops-header">
                  <div>
                    <span className="mono-tag">ROTACIÓN DE PRODUCTORES</span>
                    <h3>Herramientas, Kits &amp; Beats de los Productores</h3>
                  </div>

                  <div className="producer-filter-pills">
                    {PRODUCER_DROP_KINDS.map((k) => (
                      <button
                        key={k}
                        type="button"
                        className={producerFilter === k ? "on" : ""}
                        onClick={() => {
                          sfx.tap();
                          setProducerFilter(k);
                        }}
                      >
                        {kindLabel(k)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="producer-drops-grid">
                  {filteredProducerDrops.length > 0 ? (
                    filteredProducerDrops.map((drop) => {
                      const isPlayingDrop =
                        currentTrack.id === drop.previewTrack.id && isPlaying;
                      const linkedProj =
                        projects.find((p) => p.id === drop.projectId) ||
                        STANDBY_PROJECT;
                      return (
                        <div
                          key={drop.id}
                          className={`producer-drop-card ${isPlayingDrop ? "is-playing" : ""}`}
                          onClick={() => playTrack(drop.previewTrack, linkedProj, false)}
                        >
                          <div className="producer-drop-top">
                            <span
                              className="producer-kind-badge"
                              style={{ background: drop.accent }}
                            >
                              {kindLabel(drop.kind)}
                            </span>
                            <span className="mono-tag">{drop.itemsCountLabel}</span>
                            <button
                              type="button"
                              className="trash-icon-btn"
                              title="Eliminar publicación"
                              onClick={(e) => {
                                e.stopPropagation();
                                sfx.tap();
                                setProducerDrops((prev) =>
                                  prev.filter((item) => item.id !== drop.id)
                                );
                              }}
                            >
                              <TrashIcon />
                            </button>
                          </div>

                          <div className="producer-drop-main">
                            <div
                              className="producer-drop-swatch"
                              style={{
                                background: `linear-gradient(135deg, ${drop.c1}, ${drop.c2})`,
                              }}
                            >
                              <span>{isPlayingDrop ? "❚❚" : "▶"}</span>
                            </div>
                            <div>
                              <h4>{drop.title}</h4>
                              <span className="producer-byline">
                                por <b>{drop.producer}</b> ({drop.producerHandle})
                              </span>
                            </div>
                          </div>

                          <p className="producer-drop-desc">{drop.description}</p>

                          <div className="producer-drop-foot">
                            <span className="meta-chip">{drop.bpmLabel}</span>
                            <span className="meta-chip">{drop.keyLabel}</span>
                            <span className="producer-listen-cta">
                              {isPlayingDrop ? "Sonando demo..." : "▶ Escuchar preview"}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div style={{ gridColumn: "1 / -1", padding: "36px 20px", textAlign: "center", border: "1px dashed var(--line-strong)", borderRadius: 12 }}>
                      <span className="mono-tag" style={{ display: "inline-block", marginBottom: 6 }}>
                        0 NOVEDADES DE PRODUCTORES
                      </span>
                      <p style={{ color: "var(--ink-secondary)", fontSize: "0.85rem", margin: "4px 0 0" }}>
                        Los beatmakers suscritos publicarán sus beatposts, drumkits y soundkits en esta sección.
                      </p>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* ==================== 2. BIBLIOTECA / GUARDADOS ==================== */}
          {tab === "biblioteca" && (
            <div
              className={`library-page ${
                meProfile.accountType !== "oyente" && librarySubTab === "proyectos" ? "library-clean" : ""
              }`}
            >
              <div className="section-header-row">
                <div className="library-title-block">
                  <span className="mono-tag">
                    {meProfile.accountType === "oyente"
                      ? "COLECCIÓN PERSONAL // GUARDADOS"
                      : "BIBLIOTECA 3D // EL TABLERO."}
                  </span>
                  <h1 className="editorial-h1">
                    {meProfile.accountType === "oyente" || librarySubTab === "guardados" ? "Guardados" : "Mis Proyectos"}
                  </h1>
                </div>

                {/* Sub-pestañas para Artistas (Mis Proyectos vs Guardados) + Botones de vista */}
                <div className="row-actions">
                  {meProfile.accountType !== "oyente" && (
                    <div className="seg-pills">
                      <button
                        type="button"
                        className={librarySubTab === "proyectos" ? "on" : ""}
                        onClick={() => {
                          sfx.tap();
                          setLibrarySubTab("proyectos");
                        }}
                      >
                        Mis Proyectos ({myProjects.length})
                      </button>
                      <button
                        type="button"
                        className={librarySubTab === "guardados" ? "on" : ""}
                        onClick={() => {
                          sfx.tap();
                          setLibrarySubTab("guardados");
                        }}
                      >
                        Guardados ({savedProjectsList.length})
                      </button>
                    </div>
                  )}

                  {/* (el modo "dos ventanas" quedó viejo con la biblioteca limpia: se sacó el switch) */}
                </div>
              </div>

              {/* Si es oyente o eligió la pestaña Guardados, se muestran los proyectos guardados */}
              {/* (si se pidió abrir un proyecto —desde Inicio, un link o una tarjeta— se muestra el proyecto, también a oyentes) */}
              {(meProfile.accountType === "oyente" || librarySubTab === "guardados") && !(insideCubeOpen && activeProject) ? (
                <div className="saved-library-section">
                  {savedProjectsList.length === 0 ? (
                    <div className="manifold-empty-cluster-overlay" style={{ position: "relative", inset: "auto", margin: "40px auto", textAlign: "center" }}>
                      <span className="mono-tag">0 PROYECTOS GUARDADOS // TU COLECCIÓN</span>
                      <h3 style={{ fontSize: "1.4rem", margin: "10px 0" }}>Todavía no guardaste ningún proyecto</h3>
                      <p style={{ maxWidth: 460, margin: "0 auto 20px", color: "var(--ink-secondary)", fontSize: "0.85rem" }}>
                        Abrí cualquier link compartido de un proyecto o explorá el Inicio y tocá &ldquo;+ Guardar en Biblioteca&rdquo; para tenerlo siempre en tu colección.
                      </p>
                      <button type="button" className="apple-btn primary" onClick={() => navigate("inicio")}>
                        Explorar música de la escena →
                      </button>
                    </div>
                  ) : (
                    <div className="saved-projects-grid">
                      {savedProjectsList.map((sp) => (
                        <div key={sp.id} className="saved-project-card">
                          <div
                            className="saved-card-header"
                            style={{ cursor: "pointer" }}
                            onClick={() => {
                              setSelectedProjectId(sp.id);
                              setLibrarySubTab("proyectos");
                              setInsideCubeOpen(true);
                            }}
                          >
                            <img decoding="async"
                              src={sp.coverUrl || "/covers/perdon-la-demora.jpg"}
                              alt={sp.title}
                              className="saved-card-thumb"
                            />
                            <div className="saved-card-meta">
                              <span className="mono-tag" style={{ fontSize: "0.68rem" }}>
                                {sp.type.toUpperCase()} · {sp.tracks.length} TRACKS
                              </span>
                              <h3>{sp.title}</h3>
                              <p>{sp.artist} · {sp.zone}</p>
                            </div>
                          </div>

                          <div className="saved-card-actions">
                            <button
                              type="button"
                              className="apple-btn primary"
                              style={{ fontSize: "0.8rem", padding: "6px 14px", flex: 1, justifyContent: "center" }}
                              onClick={() => {
                                if (sp.tracks[0]) playTrack(sp.tracks[0], sp, false);
                              }}
                            >
                              ▶ Reproducir ({sp.tracks.length})
                            </button>
                            <button
                              type="button"
                              className="apple-btn ghost"
                              style={{ fontSize: "0.8rem", padding: "6px 12px" }}
                              onClick={() => {
                                setSelectedProjectId(sp.id);
                                setLibrarySubTab("proyectos");
                                setInsideCubeOpen(true);
                              }}
                            >
                              Abrir
                            </button>
                            <button
                              type="button"
                              className="apple-btn ghost"
                              style={{ fontSize: "0.8rem", padding: "6px 12px" }}
                              onClick={() => toggleSaveProject(sp.id)}
                              title="Quitar de Guardados"
                            >
                              ✕ Quitar
                            </button>
                            <button
                              type="button"
                              className="apple-btn ghost"
                              style={{ fontSize: "0.8rem", padding: "6px 10px" }}
                              onClick={() => handleCopyProjectLink(sp.id)}
                              title="Copiar link para compartir"
                            >
                              {shareCopiedId === sp.id ? "✓" : "🔗"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="library-inside-stack"
                  onPointerMove={(e) => {
                    if (!insideCubeOpen) return;
                    if (e.clientX > 110) {
                      hasEnteredInspectorRef.current = true;
                    } else if (hasEnteredInspectorRef.current && e.clientX <= 12) {
                      hasEnteredInspectorRef.current = false;
                      sfx.close();
                      setInsideCubeOpen(false);
                    }
                  }}
                >
                  {/* Escena 3D de Mis Proyectos (se muestra siempre en Lado a Lado, o cuando estás afuera del cubo en modo Por defecto) */}
                  {/* "+" de la Biblioteca: las mismas opciones que en el perfil */}
                  {(!insideCubeOpen || !activeProject) && !isGuest && (
                    <div className="pf-menu-wrap library-add-wrap">
                      <button
                        type="button"
                        className="pf-btn icon solid"
                        aria-label="Agregar proyecto"
                        title="Agregar"
                        aria-expanded={libraryAddMenuOpen}
                        onClick={(e) => {
                          e.stopPropagation();
                          sfx.tap();
                          setLibraryAddMenuOpen((v) => !v);
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                          <path d="M12 5v14M5 12h14" />
                        </svg>
                      </button>
                      {libraryAddMenuOpen && (
                        <>
                          <div className="pf-menu-scrim" onClick={() => setLibraryAddMenuOpen(false)} />
                          <div className="pf-menu" role="menu">
                            <button type="button" role="menuitem" onClick={() => { setLibraryAddMenuOpen(false); sfx.open(); navigate("crear-proyecto"); }}>
                              <span>Crear proyecto</span>
                            </button>
                            <button type="button" role="menuitem" onClick={() => { setLibraryAddMenuOpen(false); sfx.open(); navigate("subir"); }}>
                              <span>Subir tracks</span>
                            </button>
                            <button type="button" role="menuitem" onClick={() => { setLibraryAddMenuOpen(false); sfx.open(); setImportOpen(true); }}>
                              <span>Importar carpetas o .zip</span>
                            </button>
                            <button type="button" role="menuitem" onClick={() => { setLibraryAddMenuOpen(false); sfx.open(); setImportRemote(true); setImportOpen(true); }}>
                              <span>Importar desde [untitled]</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                  {(!insideCubeOpen || !activeProject) && (
                    <ManifoldLibrary3D
                      folders={projectFolders}
                      folderOf={folderOf}
                      meId={meProfile.id}
                      onFolderDrop={handleFolderDrop}
                      onRenameFolder={handleRenameFolder}
                      onUngroupFolder={handleUngroupFolder}
                      projects={likedProject ? [likedProject, ...myProjects] : myProjects}
                      selectedProjectId={activeProject?.id || ""}
                      savedCount={savedProjectsList.length}
                      onOpenSaved={() => {
                        setInsideCubeOpen(false);
                        setLibrarySubTab("guardados");
                      }}
                      viewMode={libraryViewMode}
                      onChangeViewMode={(m) => setLibraryViewMode(m)}
                      onSelectProject={(proj) => setSelectedProjectId(proj.id)}
                      onDiveIntoProject={(proj) => {
                        setSelectedProjectId(proj.id);
                        setInsideCubeOpen(true);
                      }}
                      onOpenCreateProject={() => navigate("crear-proyecto")}
                      onDeleteProject={handleDeleteProject}
                      onUploadProjectVideo={handleUploadProjectVideo}
                      onUploadProjectTrack={handleUploadProjectTrack}
                      dropTargetProjectId={dropTargetProjectId}
                      transferAnimation={
                        transferAnimation?.active
                          ? {
                              trackTitle: transferAnimation.track.title,
                              targetProjectId: transferAnimation.targetProjectId,
                            }
                          : null
                      }
                    />
                  )}

                {/* Capa ergonómica para volver haciendo click en cualquier costado vacío o llevando el mouse al borde izquierdo */}
                {activeProject && insideCubeOpen && (
                  <>
                    <div
                      className="inspector-outside-dismiss-layer"
                      onClick={() => {
                        sfx.close();
                        setInsideCubeOpen(false);
                      }}
                    />
                    <button
                      type="button"
                      className="inspector-left-edge-sensor"
                      aria-label="Volver"
                      onClick={() => {
                        sfx.close();
                        setInsideCubeOpen(false);
                      }}
                    />
                  </>
                )}

                {/* Interior del Proyecto / Inspector con Spinner 3D (se muestra al entrar al cubo en Modo Por defecto, o al lado en Modo 2) */}
                {activeProject && insideCubeOpen && (
                  <MobileSheetPortal>
                  <motion.section
                    key={`inspector-inside-${activeProject.id}`}
                    className={`project-inspector-sheet ${activeProject?.id === LIKED_PROJECT_ID ? "is-liked-playlist" : ""}`}
                    onClick={(e) => e.stopPropagation()}
                    onTouchStart={(e) => {
                      const t = e.touches[0];
                      if (t) inspectorTouchStartRef.current = { x: t.clientX, y: t.clientY };
                    }}
                    onTouchEnd={(e) => {
                      if (!insideCubeOpen) return;
                      const start = inspectorTouchStartRef.current;
                      const end = e.changedTouches[0];
                      inspectorTouchStartRef.current = null;
                      if (!start || !end) return;
                      const dx = end.clientX - start.x;
                      const dy = end.clientY - start.y;
                      if (dx > 75 && Math.abs(dy) < 55) {
                        sfx.close();
                        setInsideCubeOpen(false);
                      }
                    }}
                    initial={{ opacity: 0, scale: 0.96, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {/* ==================== UI MÓVIL ESTILO [untitled] (IDÉNTICA A IMG_3888.png EN CELULAR) ==================== */}
                    <div className="untitled-mobile-project-view pv-album" style={{ ["--pv-tint" as string]: activeProject.c1 || "#3a3a44" }}>
                      <div className="untitled-mobile-topbar">
                        <button
                          type="button"
                          className="untitled-icon-squircle"
                          aria-label="Volver a Mis proyectos"
                          onClick={() => {
                            sfx.close();
                            setProjectSearchOpen(false);
                            setProjectSearchQuery("");
                            setProjectMenuOpen(false);
                            setMobileTrackMenuId(null);
                            setInsideCubeOpen(false);
                          }}
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="15 18 9 12 15 6" />
                          </svg>
                        </button>

                        <div className="untitled-top-right-group">
                          {activeProject.spotifyUrl && (
                            <a
                              href={activeProject.spotifyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="untitled-icon-squircle"
                              aria-label="Abrir en Spotify"
                              title="Abrir en Spotify"
                              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                            >
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="#1DB954">
                                <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
                              </svg>
                            </a>
                          )}
                          </div>
                      </div>

                      {projectSearchOpen && (
                        <div className="untitled-mobile-search-bar">
                          <input
                            type="text"
                            value={projectSearchQuery}
                            onChange={(e) => setProjectSearchQuery(e.target.value)}
                            placeholder="Buscar track, productor, BPM o Key..."
                            className="untitled-mobile-search-input"
                          />
                          {projectSearchQuery && (
                            <button
                              type="button"
                              className="untitled-search-clear"
                              onClick={() => setProjectSearchQuery("")}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      )}

                      {projectMenuOpen && (
                        <>
                          <div
                            className="apple-popover-backdrop"
                            onClick={() => setProjectMenuOpen(false)}
                          />
                          <div className="untitled-mobile-menu-sheet">
                            {canEditActive && (
                              <>
                                <button
                                  type="button"
                                  className="untitled-menu-item"
                                  onClick={() => {
                                    setProjectMenuOpen(false);
                                    setEditingTitleProjectId(activeProject.id);
                                    setInlineTitleValue(activeProject.title);
                                  }}
                                >
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 20h9" />
                                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                  </svg>
                                  <span>Cambiar nombre</span>
                                </button>
                                <label className="untitled-menu-item">
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="12" y1="5" x2="12" y2="19" />
                                    <line x1="5" y1="12" x2="19" y2="12" />
                                  </svg>
                                  <span>Añadir tracks</span>
                                  <input
                                    type="file"
                                    multiple
                                    accept=".wav,.mp3,.m4a,.flac,.aac,.ogg,.aiff,.alac,.opus,audio/wav,audio/x-wav,audio/wave,audio/mpeg,audio/mp3,audio/x-m4a,audio/aac,audio/flac,audio/ogg"
                                    hidden
                                    onChange={(e) => {
                                      if (e.target.files && e.target.files.length > 0) {
                                        void handleUploadMultipleProjectTracks(
                                          activeProject.id,
                                          e.target.files
                                        );
                                        setProjectMenuOpen(false);
                                        e.target.value = "";
                                      }
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  className="untitled-menu-item"
                                  onClick={() => {
                                    setProjectMenuOpen(false);
                                    setEditingProject(activeProject);
                                  }}
                                >
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 20h9" />
                                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                  </svg>
                                  <span>Editar detalles</span>
                                </button>
                                <label className="untitled-menu-item">
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                    <circle cx="8.5" cy="8.5" r="1.5" />
                                    <polyline points="21 15 16 10 5 21" />
                                  </svg>
                                  <span>Cambiar portada</span>
                                  <input
                                    type="file"
                                    accept="image/*,image/gif"
                                    hidden
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) {
                                        const pid = activeProject.id;
                                        coverCrop.pick(f, (url) => handleUpdateProjectCover(pid, url));
                                        setProjectMenuOpen(false);
                                        e.target.value = "";
                                      }
                                    }}
                                  />
                                </label>
                                <label className="untitled-menu-item">
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <polygon points="23 7 16 12 23 17 23 7" />
                                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                                  </svg>
                                  <span>
                                    {activeProject.videos.some((v) => Boolean(v.url))
                                      ? "Cambiar Canvas"
                                      : "Subir Canvas"}
                                  </span>
                                  <input
                                    type="file"
                                    accept="video/mp4,video/webm,image/gif,image/*,video/*"
                                    hidden
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) {
                                        handleUploadProjectVideo(activeProject.id, file);
                                        setProjectMenuOpen(false);
                                        e.target.value = "";
                                      }
                                    }}
                                  />
                                </label>
                              </>
                            )}
                            {activeIsMine && (
                              <button
                                type="button"
                                className="untitled-menu-item"
                                onClick={() => {
                                  sfx.tick();
                                  updateProjectMeta(activeProject.id, { visibility: nextVisibility(activeProject.visibility) });
                                  setProjectMenuOpen(false);
                                }}
                              >
                                <VisibilityIcon v={nextVisibility(activeProject.visibility)} size={16} />
                                <span>
                                  Privacidad: {VISIBILITY_LABEL[(activeProject.visibility as ProjectVisibility) || "private"]} → {VISIBILITY_LABEL[nextVisibility(activeProject.visibility)]}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="untitled-menu-item"
                              onClick={() => {
                                handleCopyProjectLink(activeProject.id);
                                setProjectMenuOpen(false);
                              }}
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                                <polyline points="16 6 12 2 8 6" />
                                <line x1="12" y1="2" x2="12" y2="15" />
                              </svg>
                              <span>Compartir invitación</span>
                            </button>
                            {!activeIsMine && (
                              <button
                                type="button"
                                className="untitled-menu-item"
                                onClick={() => {
                                  toggleSaveProject(activeProject.id);
                                  setProjectMenuOpen(false);
                                }}
                              >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill={savedProjectIds.includes(activeProject.id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                                </svg>
                                <span>
                                  {savedProjectIds.includes(activeProject.id)
                                    ? "Quitar de Biblioteca"
                                    : "Guardar en Biblioteca"}
                                </span>
                              </button>
                            )}
                            {activeProject.spotifyUrl && (
                              <a
                                href={activeProject.spotifyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="untitled-menu-item"
                                onClick={() => setProjectMenuOpen(false)}
                                style={{ textDecoration: "none" }}
                              >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="#1DB954">
                                  <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
                                </svg>
                                <span>Escuchar en Spotify</span>
                              </a>
                            )}
                            {activeIsMine && (
                              <>
                                <div className="untitled-menu-divider" />
                                <button
                                  type="button"
                                  className="untitled-menu-item danger"
                                  onClick={() => {
                                    setProjectMenuOpen(false);
                                    if (
                                      window.confirm(
                                        `¿Eliminar "${activeProject.title}"? No se puede deshacer.`
                                      )
                                    ) {
                                      handleDeleteProject(activeProject.id);
                                    }
                                  }}
                                >
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="3 6 5 6 21 6" />
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                  </svg>
                                  <span>Eliminar proyecto</span>
                                </button>
                              </>
                            )}
                          </div>
                        </>
                      )}

                      {/* Portada cuadrada grande */}
                      <div className="pv-cover-wrap">
                        <div
                          className="pv-cover"
                          style={{
                            background: activeProject.coverUrl
                              ? `url(${activeProject.coverUrl}) center / cover no-repeat`
                              : `linear-gradient(135deg, ${activeProject.c1 || "#1c1c1e"} 0%, ${activeProject.c2 || "#2c2c2e"} 135%)`,
                          }}
                        >
                          {!activeProject.coverUrl && <strong>{activeProject.tracks[0]?.glyph || "01"}</strong>}
                        </div>
                      </div>

                      {/* Fila de Título + Subtítulo + Botón Play Blanco Squircle */}
                      <div className="untitled-mobile-title-row">
                        <div className="untitled-mobile-title-copy">
                          {editingTitleProjectId === activeProject.id ? (
                            <form
                              className="inline-project-title-form mobile"
                              onSubmit={(e) => {
                                e.preventDefault();
                                handleSaveInlineTitle(activeProject.id, inlineTitleValue);
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                className="inline-project-title-input mobile"
                                value={inlineTitleValue}
                                autoFocus
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => setInlineTitleValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") setEditingTitleProjectId(null);
                                }}
                                onBlur={() => handleSaveInlineTitle(activeProject.id, inlineTitleValue)}
                                placeholder="Nombre del proyecto..."
                                maxLength={80}
                              />
                              <div className="inline-title-btn-group">
                                <button
                                  type="submit"
                                  className="inline-title-confirm-btn"
                                  title="Guardar nombre"
                                  onMouseDown={(e) => e.preventDefault()}
                                >
                                  ✓
                                </button>
                                <button
                                  type="button"
                                  className="inline-title-cancel-btn"
                                  onClick={() => setEditingTitleProjectId(null)}
                                >
                                  ✕
                                </button>
                              </div>
                            </form>
                          ) : (
                            <div
                              className={`untitled-mobile-title-wrap ${canEditActive ? "is-editable" : ""}`}
                              onClick={() => {
                                if (canEditActive) {
                                  setEditingTitleProjectId(activeProject.id);
                                  setInlineTitleValue(activeProject.title);
                                }
                              }}
                              title={canEditActive ? "Tocá para cambiar el nombre del proyecto" : undefined}
                            >
                              <h1 className="untitled-mobile-title">{activeProject.title}</h1>
                              {canEditActive && (
                                <button
                                  type="button"
                                  className="inline-title-edit-trigger"
                                  aria-label="Cambiar nombre del proyecto"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingTitleProjectId(activeProject.id);
                                    setInlineTitleValue(activeProject.title);
                                  }}
                                >
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 20h9" />
                                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                  </svg>
                                </button>
                              )}
                            </div>
                          )}
                          {(() => {
                            const owner = [meProfile, ...communityArtists].find((a) => a && a.id && a.id === activeProject.artistId);
                            const label = projectArtistLabel(activeProject);
                            const made = activeProject.createdAt ? new Date(activeProject.createdAt) : null;
                            return (
                              <>
                                {label && (
                                  <button type="button" className="pv-artist" onClick={() => navigateToArtist(label)}>
                                    <span className="pv-artist-avatar" style={owner?.avatarUrl ? { backgroundImage: `url(${owner.avatarUrl})` } : undefined}>
                                      {!owner?.avatarUrl && label.charAt(0).toUpperCase()}
                                    </span>
                                    <b>{label}</b>
                                  </button>
                                )}
                                <p className="untitled-mobile-subtitle">
                                  {activeProject.type} • {activeProject.tracks.length} {activeProject.tracks.length === 1 ? "track" : "tracks"} • {formatProjectTotalDuration(activeProject.tracks)}
                                  {made && !isNaN(made.getTime()) ? ` • ${made.toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" })}` : ""}
                                </p>
                              </>
                            );
                          })()}
                          {activeProject.visualsBy === "2kolorstudio" && (
                            <a className="visuals-credit-badge" href="/estudio/2kolorstudio" onClick={(e) => e.stopPropagation()}>
                              <span aria-hidden>◆</span> Visuales por 2kolorstudio
                            </a>
                          )}
                        </div>

                        </div>

                      <div className="pv-actions">
                        {canEditActive ? (
                          <label className="pv-act" aria-label="Agregar tracks" title="Agregar tracks">
                            {uploadingTrackProjectId === activeProject.id ? (
                              <span className="pv-act-spin" aria-hidden />
                            ) : (
                              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9.2" /><path d="M12 7.6v8.8M7.6 12h8.8" /></svg>
                            )}
                            <input
                              type="file"
                              multiple
                              accept=".wav,.mp3,.m4a,.flac,.aac,.ogg,.aiff,.alac,.opus,audio/wav,audio/x-wav,audio/wave,audio/mpeg,audio/mp3,audio/x-m4a,audio/aac,audio/flac,audio/ogg"
                              hidden
                              onChange={(e) => {
                                if (e.target.files && e.target.files.length > 0) {
                                  void handleUploadMultipleProjectTracks(activeProject.id, e.target.files);
                                  e.target.value = "";
                                }
                              }}
                            />
                          </label>
                        ) : activeProject.id !== LIKED_PROJECT_ID ? (
                          <button
                            type="button"
                            className={`pv-act ${savedProjectIds.includes(activeProject.id) ? "is-on" : ""}`}
                            aria-label={savedProjectIds.includes(activeProject.id) ? "Quitar de Biblioteca" : "Guardar en Biblioteca"}
                            onClick={() => toggleSaveProject(activeProject.id)}
                          >
                            {savedProjectIds.includes(activeProject.id) ? (
                              <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="10" fill="currentColor" /><path d="M7.6 12.3l3 3 5.8-6.2" fill="none" stroke="var(--pv-check, #000)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            ) : (
                              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="9.2" /><path d="M12 7.6v8.8M7.6 12h8.8" /></svg>
                            )}
                          </button>
                        ) : null}
                        {activeProject.id !== LIKED_PROJECT_ID && (
                          <button
                            type="button"
                            className={`pv-act ${shareCopiedId === activeProject.id ? "is-on" : ""}`}
                            aria-label="Invitar o compartir link del proyecto"
                            onClick={() => {
                              setProjectMenuOpen(false);
                              handleCopyProjectLink(activeProject.id);
                            }}
                          >
                            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></svg>
                          </button>
                        )}
                        <button
                          type="button"
                          className={`pv-act ${projectSearchOpen ? "is-on" : ""}`}
                          aria-label="Buscar track en el proyecto"
                          onClick={() => {
                            sfx.tap();
                            setProjectMenuOpen(false);
                            setProjectSearchOpen((v) => !v);
                            if (projectSearchOpen) setProjectSearchQuery("");
                          }}
                        >
                          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><line x1="20.5" y1="20.5" x2="16.2" y2="16.2" /></svg>
                        </button>
                        <button
                          type="button"
                          className={`pv-act ${projectMenuOpen ? "is-on" : ""}`}
                          aria-label="Más opciones del proyecto"
                          onClick={() => {
                            sfx.tap();
                            setProjectSearchOpen(false);
                            setProjectMenuOpen((m) => !m);
                          }}
                        >
                          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
                        </button>
                        <span className="pv-spacer" />
                        <button
                          type="button"
                          className={`pv-act ${shuffle ? "is-on is-accent" : ""}`}
                          aria-label={shuffle ? "Sacar aleatorio" : "Aleatorio"}
                          aria-pressed={shuffle}
                          onClick={() => {
                            sfx.tap();
                            setShuffle((v) => !v);
                          }}
                        >
                          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 7h3.5c2 0 3.2 1 4.3 2.7l2.4 4.6c1.100 1.700 2.300 2.700 4.300 2.700H21" /><path d="M3 17h3.5c1.300 0 2.300-.5 3.100-1.300M13.900 8.300c.9-.8 1.900-1.300 3.600-1.300H21" /><polyline points="18.300 4.300 21 7 18.300 9.700" /><polyline points="18.300 14.300 21 17 18.300 19.700" /></svg>
                        </button>

                        <button
                          type="button"
                          className={`untitled-mobile-play-btn ${
                            isPlaying && activeProject.tracks.some((tr) => tr.id === currentTrack.id) ? "is-playing" : ""
                          }`}
                          aria-label="Reproducir proyecto"
                          onClick={() => {
                            const isProjectPlaying =
                              isPlaying &&
                              activeProject.tracks.some((tr) => tr.id === currentTrack.id);
                            if (isProjectPlaying) {
                              togglePlay();
                            } else if (activeProject.tracks[0]) {
                              playTrack(activeProject.tracks[0], activeProject, false);
                            }
                          }}
                        >
                          {isPlaying &&
                          activeProject.tracks.some((tr) => tr.id === currentTrack.id) ? (
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                              <rect x="6" y="5" width="4" height="14" rx="1.2" />
                              <rect x="14" y="5" width="4" height="14" rx="1.2" />
                            </svg>
                          ) : (
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style={{ marginLeft: 2 }}>
                              <polygon points="6 4 20 12 6 20 6 4" />
                            </svg>
                          )}
                        </button>
                      </div>

                      {/* Lista de tracks numerada limpia */}
                      <div className="untitled-mobile-tracklist">
                          {activeProject.id === LIKED_PROJECT_ID && activeProject.tracks.length === 0 && (
                            <div className="liked-empty">
                              <span aria-hidden>♥</span>
                              <b>Todavía no tenés me gusta</b>
                              <small>Tocá el corazón en el reproductor y los tracks aparecen acá.</small>
                            </div>
                          )}
                          
                        {activeProject.tracks
                          .filter((t) => {
                            if (!projectSearchQuery.trim()) return true;
                            const q = projectSearchQuery.toLowerCase();
                            return (
                              t.title.toLowerCase().includes(q) ||
                              t.artist.toLowerCase().includes(q) ||
                              (t.prod && t.prod.toLowerCase().includes(q)) ||
                              String(t.bpm).includes(q) ||
                              t.key.toLowerCase().includes(q)
                            );
                          })
                          .map((t, idx) => {
                            const isCurrent = currentTrack.id === t.id;
                            const menuOpen = mobileTrackMenuId === t.id;
                            const menuUp = menuOpen && mobileTrackMenuUp;
                            const isDragged = draggedTrack?.track.id === t.id;
                            const isDropBefore = dropTargetTrackIndex === idx && draggedTrack && draggedTrack.sourceIndex > idx;
                            const isDropAfter = dropTargetTrackIndex === idx && draggedTrack && draggedTrack.sourceIndex < idx;
                            return (
                              <div
                                key={t.id}
                                data-track-index={idx}
                                data-track-id={t.id}
                                className={`untitled-mobile-track-item ${
                                  isDragged ? "is-drag-source" : ""
                                } ${isDropBefore ? "is-drop-target-before" : ""} ${
                                  isDropAfter ? "is-drop-target-after" : ""
                                }`}
                              >
                                <div
                                  className={`untitled-mobile-track-row ${
                                    isCurrent ? "is-playing" : ""
                                  }`}
                                  onClick={() => {
                                    if (!draggedTrack && !dragEndedRecentlyRef.current) playTrack(t, activeProject, false);
                                  }}
                                >
                                  {canEditActive && (
                                    <button
                                      type="button"
                                      className="track-drag-handle mobile"
                                      title="Arrastrá para reordenar o mover de proyecto"
                                      onPointerDown={(e) => startDraggingTrack(e, t, idx)}
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                        <circle cx="9" cy="6" r="2.2" />
                                        <circle cx="15" cy="6" r="2.2" />
                                        <circle cx="9" cy="12" r="2.2" />
                                        <circle cx="15" cy="12" r="2.2" />
                                        <circle cx="9" cy="18" r="2.2" />
                                        <circle cx="15" cy="18" r="2.2" />
                                      </svg>
                                    </button>
                                  )}
                                  <span className="untitled-mobile-track-num">
                                    {isCurrent && isPlaying ? "▶" : idx + 1}
                                  </span>

                                  <div className="untitled-mobile-track-info">
                                    <b>{t.title}</b>
                                    <span>
                                      {t.artist}
                                      {t.feat ? ` · ft. ${t.feat}` : ""} · {t.bpm} BPM · {t.key}
                                      {playsLabel(t.id) ? ` · ${playsLabel(t.id)}` : ""}
                                    </span>
                                  </div>

                                  <div className="untitled-mobile-track-actions">
                                    {activeProject.visibility === "public" && (
                                      <span className="untitled-globe-badge" aria-hidden="true">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                                          <circle cx="12" cy="12" r="10" />
                                          <line x1="2" y1="12" x2="22" y2="12" />
                                          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                                        </svg>
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      className="untitled-mobile-track-dots"
                                      aria-label={`Opciones de ${t.title}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        sfx.tap();
                                        setMobileTrackMenuUp(false);
                                        setMobileTrackMenuId(menuOpen ? null : t.id);
                                      }}
                                    >
                                      •••
                                    </button>
                                  </div>
                                </div>

                                {menuOpen && (
                                  <div
                                    className={`untitled-track-inline-menu ${menuUp ? "is-up" : ""}`}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {canDownloadTrack(activeProject?.id, t.id) && (
                                    <button
                                      type="button"
                                      className="untitled-track-menu-btn"
                                      onClick={async () => {
                                        sfx.tap();
                                        setMobileTrackMenuId(null);
                                        const url =
                                          t.customAudioUrl ||
                                          customAudioMap[t.id] ||
                                          (await resolveTrackAudioUrl(t.id));
                                        await downloadTrackAudio(t.title, t.artist, await resolveOriginalAudioUrl(t.id, url));
                                      }}
                                    >
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                        <polyline points="7 10 12 15 17 10" />
                                        <line x1="12" y1="15" x2="12" y2="3" />
                                      </svg>
                                      <span>Descargar audio</span>
                                    </button>
                                    )}
                                    <button
                                      type="button"
                                      className="untitled-track-menu-btn"
                                      onClick={() => {
                                        sfx.open();
                                        setMobileTrackMenuId(null);
                                        openRecorder(t, activeProject);
                                      }}
                                    >
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="M16 10l6-3v10l-6-3z" /></svg>
                                      <span>Grabarme con el tema</span>
                                    </button>
                                    {activeIsMine && (
                                      <button
                                        type="button"
                                        className="untitled-track-menu-btn"
                                        onClick={() => {
                                          sfx.open();
                                          setMobileTrackMenuId(null);
                                          setInvitingTrack({ projectId: activeProject.id, track: t });
                                        }}
                                      >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></svg>
                                        <span>Compartir track</span>
                                      </button>
                                    )}
                                    {!canEditActive && trackInvites[t.id] === "edit" && (
                                      <button
                                        type="button"
                                        className="untitled-track-menu-btn"
                                        onClick={() => {
                                          sfx.open();
                                          setMobileTrackMenuId(null);
                                          setEditingTrack(t);
                                        }}
                                      >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
                                        <span>Editar ({t.bpm} BPM · {t.key})</span>
                                      </button>
                                    )}
                                    {canEditActive && (
                                      <>
                                        <button
                                          type="button"
                                          className="untitled-track-menu-btn"
                                          onClick={() => {
                                            sfx.open();
                                            setMobileTrackMenuId(null);
                                            setEditingTrack(t);
                                          }}
                                        >
                                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M12 20h9" />
                                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                          </svg>
                                          <span>Editar ({t.bpm} BPM · {t.key})</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="untitled-track-menu-btn"
                                          onClick={() => {
                                            sfx.open();
                                            setMobileTrackMenuId(null);
                                            setMoveTrackSheet({ track: t, sourceProjectId: activeProject.id });
                                          }}
                                        >
                                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M5 12h14" />
                                            <path d="m13 6 6 6-6 6" />
                                          </svg>
                                          <span>Mover a otro proyecto</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="untitled-track-menu-btn danger"
                                          onClick={() => {
                                            sfx.tap();
                                            setMobileTrackMenuId(null);
                                            handleDeleteTrack(activeProject.id, t.id);
                                          }}
                                        >
                                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <polyline points="3 6 5 6 21 6" />
                                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                                          </svg>
                                          <span>Eliminar track</span>
                                        </button>
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    </div>



                    <div
                      className={`inspector-unified-stage ${activeProject.id === LIKED_PROJECT_ID ? "is-liked-playlist" : ""} ${
                        activeProject.videos.length > 0 && activeProject.videos[0].url
                          ? "has-canvas-bg"
                          : ""
                      }`}
                    >
                      {/* ==================== CANVAS DETRÁS DE TODO ==================== */}
                      {activeProject.videos.length > 0 && activeProject.videos[0].url && (
                        <div className="inspector-canvas-backdrop" aria-hidden="true">
                          {activeProject.videos[0].mediaType === "image" ||
                          /^data:image\//i.test(activeProject.videos[0].url) ||
                          /\.(gif|png|jpe?g|webp|avif)(\?|$)/i.test(activeProject.videos[0].url) ||
                          /\.(gif|png|jpe?g|webp|avif)$/i.test(activeProject.videos[0].label) ? (
                            <>
                              <img decoding="async"
                                src={activeProject.videos[0].url}
                                alt=""
                                className="canvas-backdrop-ambient"
                              />
                              <img decoding="async"
                                src={activeProject.videos[0].url}
                                alt={activeProject.videos[0].label}
                                className="canvas-backdrop-media"
                              />
                            </>
                          ) : (
                            <>
                              <video
                                key={`amb-${activeProject.videos[0].url}`}
                                src={activeProject.videos[0].url}
                                autoPlay
                                loop
                                muted
                                playsInline
                                disablePictureInPicture
                                onLoadedMetadata={(e) => {
                                  e.currentTarget.play().catch(() => {});
                                }}
                                className="canvas-backdrop-ambient"
                              />
                              <video
                                key={`med-${activeProject.videos[0].url}`}
                                src={activeProject.videos[0].url}
                                autoPlay
                                loop
                                muted
                                playsInline
                                disablePictureInPicture
                                controlsList="nodownload noplaybackrate nofullscreen"
                                onLoadedMetadata={(e) => {
                                  e.currentTarget.play().catch(() => {});
                                }}
                                className="canvas-backdrop-media"
                              />
                            </>
                          )}
                          <div className="canvas-backdrop-scrim" />
                        </div>
                      )}

                      {/* ==================== SPLIT PRINCIPAL: VINILO A LA IZQUIERDA + TÍTULO Y TRACKS A LA DERECHA ==================== */}
                      <div className="inspector-split">
                        <DiscSpinner3D
                          project={activeProject}
                          currentTrackId={currentTrack.id}
                          onPlayTrack={(tr, pr) => playTrack(tr, pr, false)}
                          onDeleteTrack={canEditActive ? handleDeleteTrack : undefined}
                          onOpenCover={() => {
                            sfx.open();
                            setCoverLightbox({
                              url: activeProject.coverUrl,
                              title: activeProject.title,
                              c1: activeProject.c1,
                              c2: activeProject.c2,
                            });
                          }}
                        />

                        <div
                          className="inspector-tracklist"
                          onWheel={(e) => {
                            // La ruedita en cualquier parte del panel mueve la lista de tracks
                            const list = (e.currentTarget as HTMLElement).querySelector(
                              ".inspector-tracks-list-scroll"
                            ) as HTMLElement | null;
                            if (!list || list.contains(e.target as Node)) return;
                            list.scrollTop += e.deltaY;
                          }}
                        >
                          <div className="inspector-project-head">
                            <div className="inspector-top-badges-row">
                              <div className="inspector-top-badges-left">
                                <button
                                  type="button"
                                  className="compact-back-pill-btn"
                                  onClick={() => {
                                    sfx.close();
                                    setInsideCubeOpen(false);
                                  }}
                                  aria-label="Volver a Mis proyectos"
                                >
                                  <span className="back-arrow-icon">←</span>
                                  <span>Volver</span>
                                </button>
                                <div className="project-editable-meta-bar">
                                  <div className="meta-pill-static">
                                    <b>{activeProject.type}</b>
                                  </div>
                                  <div className="meta-pill-static">
                                    <b>{activeProject.tracks.length} tracks</b>
                                  </div>
                                {activeIsMine ? (
                                  <button
                                    type="button"
                                    className={`visibility-toggle ${activeProject.visibility === "public" ? "on" : ""}`}
                                    onClick={() => {
                                      sfx.tick();
                                      updateProjectMeta(activeProject.id, { visibility: nextVisibility(activeProject.visibility) });
                                    }}
                                    title={`${VISIBILITY_HINT[(activeProject.visibility as ProjectVisibility) || "private"]} Tocá para cambiar.`}
                                  >
                                    <VisibilityIcon v={activeProject.visibility} />
                                    <span style={{ marginLeft: 5 }}>{VISIBILITY_LABEL[(activeProject.visibility as ProjectVisibility) || "private"]}</span>
                                  </button>
                                ) : (
                                  <>
                                    <div className="meta-pill-static">
                                      <b>{VISIBILITY_LABEL[(activeProject.visibility as ProjectVisibility) || "private"]}</b>
                                    </div>
                                    {activeInviteRole === "edit" && (
                                      <div className="meta-pill-static invite-role-pill edit">
                                        <b>Invitación · Podés editar</b>
                                      </div>
                                    )}
                                    {activeInviteRole === "listen" && (
                                      <div className="meta-pill-static invite-role-pill listen">
                                        <b>Invitación · Solo escuchar</b>
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                              <div className="inspector-compact-actions" style={{ position: "relative" }}>
                                {canEditActive && (
                                  <label className="apple-btn primary compact-pill-btn" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                      <line x1="12" y1="5" x2="12" y2="19" />
                                      <line x1="5" y1="12" x2="19" y2="12" />
                                    </svg>
                                    <span>Añadir tracks</span>
                                    <input
                                      type="file"
                                      multiple
                                      accept=".wav,.mp3,.m4a,.flac,.aac,.ogg,.aiff,.alac,.opus,audio/wav,audio/x-wav,audio/wave,audio/mpeg,audio/mp3,audio/x-m4a,audio/aac,audio/flac,audio/ogg"
                                      hidden
                                      onChange={(e) => {
                                        if (e.target.files && e.target.files.length > 0) {
                                          void handleUploadMultipleProjectTracks(
                                            activeProject.id,
                                            e.target.files
                                          );
                                          e.target.value = "";
                                        }
                                      }}
                                    />
                                  </label>
                                )}
                                <button
                                  type="button"
                                  className={`apple-btn ghost compact-pill-btn ${
                                    shareCopiedId === activeProject.id ? "copied-ok" : ""
                                  }`}
                                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                                  onClick={() => handleCopyProjectLink(activeProject.id)}
                                  title={`Generar link de Invitación al ${activeProject.type}`}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                                    <polyline points="16 6 12 2 8 6" />
                                    <line x1="12" y1="2" x2="12" y2="15" />
                                  </svg>
                                  <span>{shareCopiedId === activeProject.id ? "Link copiado" : "Invitar"}</span>
                                </button>
                                {activeProject.spotifyUrl && (
                                  <a
                                    href={activeProject.spotifyUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="apple-btn ghost compact-pill-btn spotify-pill-btn"
                                    style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" }}
                                    title="Abrir álbum en Spotify"
                                  >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="#1DB954">
                                      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
                                    </svg>
                                    <span>Spotify</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  className={`untitled-icon-squircle ${projectMenuOpen ? "is-active" : ""}`}
                                  style={{ width: 34, height: 34, borderRadius: 10 }}
                                  aria-label="Más opciones del proyecto"
                                  onClick={() => {
                                    sfx.tap();
                                    setProjectMenuOpen((m) => !m);
                                  }}
                                >
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                    <circle cx="5" cy="12" r="2" />
                                    <circle cx="12" cy="12" r="2" />
                                    <circle cx="19" cy="12" r="2" />
                                  </svg>
                                </button>

                                {projectMenuOpen && (
                                  <>
                                    <div
                                      className="apple-popover-backdrop"
                                      onClick={() => setProjectMenuOpen(false)}
                                    />
                                    <div
                                      className="untitled-mobile-menu-sheet desktop-popover-menu"
                                    >
                                      {canEditActive && (
                                        <>
                                          <button
                                            type="button"
                                            className="untitled-menu-item"
                                            onClick={() => {
                                              setProjectMenuOpen(false);
                                              setEditingTitleProjectId(activeProject.id);
                                              setInlineTitleValue(activeProject.title);
                                            }}
                                          >
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                              <path d="M12 20h9" />
                                              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                            </svg>
                                            <span>Cambiar nombre</span>
                                          </button>
                                          <button
                                            type="button"
                                            className="untitled-menu-item"
                                            onClick={() => {
                                              setProjectMenuOpen(false);
                                              setEditingProject(activeProject);
                                            }}
                                          >
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                              <path d="M12 20h9" />
                                              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                            </svg>
                                            <span>Editar detalles</span>
                                          </button>
                                          <label className="untitled-menu-item">
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                              <circle cx="8.5" cy="8.5" r="1.5" />
                                              <polyline points="21 15 16 10 5 21" />
                                            </svg>
                                            <span>Cambiar portada</span>
                                            <input
                                              type="file"
                                              accept="image/*,image/gif"
                                              hidden
                                              onChange={(e) => {
                                                const f = e.target.files?.[0];
                                                if (f) {
                                                  const pid = activeProject.id;
                                                  coverCrop.pick(f, (url) => handleUpdateProjectCover(pid, url));
                                                  setProjectMenuOpen(false);
                                                  e.target.value = "";
                                                }
                                              }}
                                            />
                                          </label>
                                          <label className="untitled-menu-item">
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                              <polygon points="23 7 16 12 23 17 23 7" />
                                              <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                                            </svg>
                                            <span>
                                              {activeProject.videos.some((v) => Boolean(v.url))
                                                ? "Cambiar Canvas"
                                                : "Subir Canvas"}
                                            </span>
                                            <input
                                              type="file"
                                              accept="video/mp4,video/webm,image/gif,image/*,video/*"
                                              hidden
                                              onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (file) {
                                                  handleUploadProjectVideo(activeProject.id, file);
                                                  setProjectMenuOpen(false);
                                                  e.target.value = "";
                                                }
                                              }}
                                            />
                                          </label>
                                          {activeProject.videos.some((v) => Boolean(v.url)) && (
                                            <button
                                              type="button"
                                              className="untitled-menu-item danger"
                                              onClick={() => {
                                                handleRemoveProjectVideo(
                                                  activeProject.id,
                                                  activeProject.videos[0].id
                                                );
                                                setProjectMenuOpen(false);
                                              }}
                                            >
                                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <line x1="18" y1="6" x2="6" y2="18" />
                                                <line x1="6" y1="6" x2="18" y2="18" />
                                              </svg>
                                              <span>Quitar Canvas</span>
                                            </button>
                                          )}
                                        </>
                                      )}
                                      {!activeIsMine && (
                                        <button
                                          type="button"
                                          className="untitled-menu-item"
                                          onClick={() => {
                                            toggleSaveProject(activeProject.id);
                                            setProjectMenuOpen(false);
                                          }}
                                        >
                                          <svg width="15" height="15" viewBox="0 0 24 24" fill={savedProjectIds.includes(activeProject.id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                                            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                                          </svg>
                                          <span>
                                            {savedProjectIds.includes(activeProject.id)
                                              ? "Quitar de Biblioteca"
                                              : "Guardar en Biblioteca"}
                                          </span>
                                        </button>
                                      )}
                                      {activeProject.spotifyUrl && (
                                        <a
                                          href={activeProject.spotifyUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="untitled-menu-item"
                                          onClick={() => setProjectMenuOpen(false)}
                                          style={{ textDecoration: "none" }}
                                        >
                                          <svg width="15" height="15" viewBox="0 0 24 24" fill="#1DB954">
                                            <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
                                          </svg>
                                          <span>Escuchar en Spotify</span>
                                        </a>
                                      )}
                                      {activeIsMine && (
                                        <>
                                          <div className="untitled-menu-divider" />
                                          <button
                                            type="button"
                                            className="untitled-menu-item danger"
                                            onClick={() => {
                                              setProjectMenuOpen(false);
                                              if (
                                                window.confirm(
                                                  `¿Eliminar "${activeProject.title}"? No se puede deshacer.`
                                                )
                                              ) {
                                                handleDeleteProject(activeProject.id);
                                              }
                                            }}
                                          >
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                              <polyline points="3 6 5 6 21 6" />
                                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                            </svg>
                                            <span>Eliminar proyecto</span>
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="inspector-title-row">
                              <div className="inspector-title-col">
                                {editingTitleProjectId === activeProject.id ? (
                                  <form
                                    className="inline-project-title-form"
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      handleSaveInlineTitle(activeProject.id, inlineTitleValue);
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <input
                                      type="text"
                                      className="inline-project-title-input"
                                      value={inlineTitleValue}
                                      autoFocus
                                      onFocus={(e) => e.target.select()}
                                      onChange={(e) => setInlineTitleValue(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Escape") setEditingTitleProjectId(null);
                                      }}
                                      onBlur={() => handleSaveInlineTitle(activeProject.id, inlineTitleValue)}
                                      placeholder="Nombre del proyecto..."
                                      maxLength={80}
                                    />
                                    <div className="inline-title-btn-group">
                                      <button
                                        type="submit"
                                        className="inline-title-confirm-btn"
                                        title="Guardar nombre (Enter)"
                                        onMouseDown={(e) => e.preventDefault()}
                                      >
                                        ✓
                                      </button>
                                      <button
                                        type="button"
                                        className="inline-title-cancel-btn"
                                        onClick={() => setEditingTitleProjectId(null)}
                                        title="Cancelar (Esc)"
                                      >
                                        ✕
                                      </button>
                                    </div>
                                  </form>
                                ) : (
                                  <div
                                    className={`inspector-project-title-wrap ${canEditActive ? "is-editable" : ""}`}
                                    onClick={() => {
                                      if (canEditActive) {
                                        setEditingTitleProjectId(activeProject.id);
                                        setInlineTitleValue(activeProject.title);
                                      }
                                    }}
                                    title={canEditActive ? "Hacé click para cambiar el nombre del proyecto" : undefined}
                                  >
                                    <h2 className="inspector-project-title">{activeProject.title}</h2>
                                    {canEditActive && (
                                      <button
                                        type="button"
                                        className="inline-title-edit-trigger"
                                        aria-label="Cambiar nombre del proyecto"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setEditingTitleProjectId(activeProject.id);
                                          setInlineTitleValue(activeProject.title);
                                        }}
                                        title="Cambiar nombre"
                                      >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M12 20h9" />
                                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                        </svg>
                                      </button>
                                    )}
                                  </div>
                                )}
                                <span
                                  className="inspector-project-artist artist-link"
                                  role="button"
                                  onClick={() => navigateToArtist(projectArtistLabel(activeProject))}
                                >
                                  {projectArtistLabel(activeProject)}
                                </span>
                              </div>
                              <div className="inspector-title-ctas">
                                {!activeIsMine && activeProject.id !== LIKED_PROJECT_ID && (
                                  <button
                                    type="button"
                                    className="apple-btn ghost"
                                    onClick={() => toggleSaveProject(activeProject.id)}
                                    title="Guardar este proyecto en tu biblioteca"
                                  >
                                    {savedProjectIds.includes(activeProject.id)
                                      ? "★ Guardado en Biblioteca"
                                      : "+ Guardar en Biblioteca"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="apple-btn primary"
                                  onClick={() =>
                                    activeProject.tracks[0] &&
                                    playTrack(activeProject.tracks[0], activeProject, true)
                                  }
                                >
                                  ▶ Reproducir
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="inspector-tracks-list-scroll">
                          {activeProject.id === LIKED_PROJECT_ID && activeProject.tracks.length === 0 && (
                            <div className="liked-empty">
                              <span aria-hidden>♥</span>
                              <b>Todavía no tenés me gusta</b>
                              <small>Tocá el corazón en el reproductor y los tracks aparecen acá.</small>
                            </div>
                          )}
                          
                            {activeProject.tracks.map((t, idx) => {
                              const isCurrent = currentTrack.id === t.id;
                              const isDragged = draggedTrack?.track.id === t.id;
                              const isDropBefore = dropTargetTrackIndex === idx && draggedTrack && draggedTrack.sourceIndex > idx;
                              const isDropAfter = dropTargetTrackIndex === idx && draggedTrack && draggedTrack.sourceIndex < idx;
                              const art = t.coverUrl || activeProject.coverUrl;
                              return (
                                <div
                                  key={t.id}
                                  data-track-index={idx}
                                  data-track-id={t.id}
                                  className={`clean-track-row ${isCurrent ? "is-playing" : ""} ${
                                    isDragged ? "is-drag-source" : ""
                                  } ${isDropBefore ? "is-drop-target-before" : ""} ${
                                    isDropAfter ? "is-drop-target-after" : ""
                                  }`}
                                  onMouseEnter={() => sfx.hover()}
                                  onClick={() => {
                                    if (!draggedTrack && !dragEndedRecentlyRef.current) playTrack(t, activeProject, false);
                                  }}
                                >
                                  {canEditActive && (
                                    <button
                                      type="button"
                                      className="track-drag-handle"
                                      title="Arrastrá para reordenar o mover de proyecto"
                                      onPointerDown={(e) => startDraggingTrack(e, t, idx)}
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                        <circle cx="9" cy="6" r="2.2" />
                                        <circle cx="15" cy="6" r="2.2" />
                                        <circle cx="9" cy="12" r="2.2" />
                                        <circle cx="15" cy="12" r="2.2" />
                                        <circle cx="9" cy="18" r="2.2" />
                                        <circle cx="15" cy="18" r="2.2" />
                                      </svg>
                                    </button>
                                  )}
                                  <span className="inspector-track-num">{idx + 1}</span>
                                  <div className="track-row-art-wrap">
                                    {art ? (
                                      <img decoding="async"
                                        src={art}
                                        alt={t.title}
                                        className="track-row-img-thumb"
                                      />
                                    ) : (
                                      <span className="track-row-art-fallback">
                                        {idx + 1}
                                      </span>
                                    )}
                                  </div>
                                  <div className="row-main">
                                    <b>{t.title}</b>
                                    <span>
                                      {t.artist}
                                      {t.feat ? ` feat. ${t.feat}` : ""}
                                      {t.prod ? ` · prod. ${t.prod}` : ""}
                                    </span>
                                  </div>
                                  <div
                                    className="row-pills"
                                    title={canEditActive || trackInvites[t.id] === "edit" ? "Tocá para editar Key y BPM" : undefined}
                                    style={canEditActive || trackInvites[t.id] === "edit" ? { cursor: "pointer" } : undefined}
                                    onClick={(e) => {
                                      if (!canEditActive && trackInvites[t.id] !== "edit") return;
                                      e.stopPropagation();
                                      setEditingTrack(t);
                                    }}
                                  >
                                    {playsLabel(t.id) && <span className="meta-chip plays-chip" title="Reproducciones">{playsLabel(t.id)}</span>}
                                    <span className="meta-chip">{t.bpm} BPM</span>
                                    <span className="meta-chip">{t.key}</span>
                                  </div>
                                  <div className="row-inline-actions">
                                    {canDownloadTrack(activeProject?.id, t.id) && (
                                    <button
                                      type="button"
                                      className="row-icon-btn"
                                      aria-label={`Descargar ${t.title}`}
                                      title={`Descargar ${t.title}`}
                                      onClick={async (e) => {
                                        e.stopPropagation();
                                        sfx.tap();
                                        const url =
                                          t.customAudioUrl ||
                                          customAudioMap[t.id] ||
                                          (await resolveTrackAudioUrl(t.id));
                                        await downloadTrackAudio(t.title, t.artist, await resolveOriginalAudioUrl(t.id, url));
                                      }}
                                    >
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11" /><polyline points="7 10 12 15 17 10" /><path d="M5 19h14" /></svg>
                                    </button>
                                    )}
                                    <button
                                      type="button"
                                      className="row-icon-btn"
                                      aria-label={`Grabarme con ${t.title}`}
                                      title="Grabarme con el tema (video para historias)"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        sfx.open();
                                        openRecorder(t, activeProject);
                                      }}
                                    >
                                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="M16 10l6-3v10l-6-3z" /></svg>
                                    </button>
                                    {activeIsMine && (
                                      <button
                                        type="button"
                                        className="row-icon-btn"
                                        title={`Compartir ${t.title}`}
                                        aria-label={`Compartir ${t.title}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          sfx.open();
                                          setInvitingTrack({ projectId: activeProject.id, track: t });
                                        }}
                                      >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></svg>
                                      </button>
                                    )}
                                    {!canEditActive && trackInvites[t.id] === "edit" && (
                                      <button
                                        type="button"
                                        className="row-snippet-btn"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setEditingTrack(t);
                                        }}
                                      >
                                        Editar
                                      </button>
                                    )}
                                    {canEditActive && (
                                      <>
                                        <button
                                          type="button"
                                          className="row-snippet-btn"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setEditingTrack(t);
                                          }}
                                        >
                                          Editar
                                        </button>
                                        <button
                                          type="button"
                                          className="trash-icon-btn"
                                          title={`Eliminar ${t.title}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDeleteTrack(activeProject.id, t.id);
                                          }}
                                        >
                                          <TrashIcon />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Botón inferior siempre visible para agregar tracks al proyecto */}
                          {canEditActive && (
                            <div className="inspector-bottom-add-bar">
                              <label
                                className={`inspector-bottom-add-tracks-btn is-minimal ${
                                  uploadingTrackProjectId === activeProject.id ? "is-busy" : ""
                                }`}
                                title="Agregar tracks (WAV · MP3)"
                                aria-label="Agregar tracks al proyecto"
                              >
                                <span className="add-plus-circle">
                                  {uploadingTrackProjectId === activeProject.id ? "…" : "+"}
                                </span>
                                <input
                                  type="file"
                                  multiple
                                  accept=".wav,.mp3,.m4a,.flac,.aac,.ogg,.aiff,.alac,.opus,audio/wav,audio/x-wav,audio/wave,audio/mpeg,audio/mp3,audio/x-m4a,audio/aac,audio/flac,audio/ogg"
                                  hidden
                                  onChange={(e) => {
                                    if (e.target.files && e.target.files.length > 0) {
                                      void handleUploadMultipleProjectTracks(
                                        activeProject.id,
                                        e.target.files
                                      );
                                      e.target.value = "";
                                    }
                                  }}
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.section>
                  </MobileSheetPortal>
                )}
              </div>
              )}
            </div>
          )}

          {/* ==================== 3. SUBIR ==================== */}
          {tab === "subir" && (
            <MacInstallerUpload
              meProfile={meProfile}
              projects={myProjects.filter(
                (p) =>
                  !p.artistId ||
                  (meProfile.id && p.artistId === meProfile.id) ||
                  projectInvites[p.id] === "edit" ||
                  p.artist.toLowerCase() === meProfile.name.toLowerCase()
              )}
              onAddTrackToProject={handleAddTrackToProject}
              onPlayTrack={(tr, pr) => playTrack(tr, pr, false)}
              onOpenCreateProject={() => navigate("crear-proyecto")}
              onGoToProject={(projId) => {
                setSelectedProjectId(projId);
                setInsideCubeOpen(true);
                navigate("biblioteca");
              }}
            />
          )}

          {/* ==================== 3B. CREAR PROYECTO (PARTÍCULAS SENTIENTES + LOGO 3D "board.") ==================== */}
          {tab === "crear-proyecto" && (
            <CreateProjectScreen
              meProfile={meProfile}
              existingCount={projects.length}
              onCancel={() => navigate("biblioteca")}
              onCreateProject={(newProj) => {
                const proj: Project = {
                  ...newProj,
                  artistId: meProfile.id,
                  visibility: newProj.visibility || "private",
                  createdAt: new Date().toISOString(),
                };
                setProjects((prev) => [proj, ...prev]);
                setSelectedProjectId(proj.id);
                setInsideCubeOpen(false);
                navigate("biblioteca");
              }}
            />
          )}

          {/* ==================== 4. PERFIL ==================== */}
          {tab === "perfil" && (
            <div className="profile-page">
              <section className="profile-hero-card">
                <div className="profile-hero-top">
                  <div
                    className="profile-avatar-large"
                    style={{
                      background: meProfile.avatarUrl ? meProfile.color : "var(--surface-secondary)",
                      border: meProfile.avatarUrl ? undefined : "1.5px dashed var(--line-strong)",
                      color: "var(--ink)",
                      cursor: "pointer",
                      position: "relative",
                      overflow: "hidden",
                    }}
                    onClick={() => {
                      sfx.open();
                      setEditProfileOpen(true);
                    }}
                    title="Tocá para cambiar tu foto de perfil"
                  >
                    {meProfile.avatarUrl ? (
                      <img decoding="async"
                        src={meProfile.avatarUrl}
                        alt={meProfile.name}
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    ) : (
                      <span>{meProfile.name.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="profile-main-copy">
                    <div className="profile-badges">
                      <span className="mono-tag">{meProfile.role}</span>
                      {meProfile.zone && <span className="mono-tag">{meProfile.zone}</span>}
                    </div>
                    <h1>
                      {meProfile.name} <em>{meProfile.handle}</em>
                    </h1>
                    {meProfile.bio && <p>{meProfile.bio}</p>}
                    {meProfile.stickers.length > 0 && (
                      <div className="profile-sticker-tray">
                        {meProfile.stickers.map((st, i) => (
                          <span key={i} className="sticker-chip">
                            {st}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="profile-cta-col">
                    <div className="profile-actions-row">
                      <button
                        type="button"
                        className="pf-btn primary"
                        onClick={() => {
                          sfx.open();
                          setEditProfileOpen(true);
                        }}
                      >
                        Editar perfil
                      </button>
                      <button
                        type="button"
                        className="pf-btn"
                        onClick={() => {
                          sfx.open();
                          setInviteFriendsModalOpen(true);
                        }}
                        title="Invitaciones exclusivas a El tablero (3 pases disponibles)"
                      >
                        Invitar
                      </button>
                      <div className="pf-menu-wrap">
                        <button
                          type="button"
                          className="pf-btn icon"
                          aria-label="Ajustes del perfil"
                          aria-expanded={profileSettingsOpen}
                          onClick={() => {
                            sfx.tap();
                            setProfileSettingsOpen((v) => !v);
                            setProfileAddMenuOpen(false);
                          }}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="3" />
                            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                          </svg>
                        </button>
                        {profileSettingsOpen && (
                          <>
                            <div className="pf-menu-scrim" onClick={() => setProfileSettingsOpen(false)} />
                            <div className="pf-menu" role="menu">
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setProfileSettingsOpen(false);
                                  sfx.open();
                                  setAuthModalOpen(true);
                                }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
                                <span>Ajustes de cuenta</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className="danger"
                                onClick={async () => {
                                  setProfileSettingsOpen(false);
                                  try {
                                    await supabase.auth.signOut({ scope: "local" });
                                  } catch {}
                                  setGoogleConnected(false);
                                  sfx.drop();
                                }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
                                <span>Cerrar sesión</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {meProfile.accountType !== "oyente" && (
                <div className="profile-metrics-bar">
                  <div>
                    <b>{myProjects.reduce((acc, p) => acc + p.tracks.length, 0)}</b>
                    <span>TRACKS</span>
                  </div>
                  <div>
                    <b>{myProjects.length}</b>
                    <span>PROYECTOS</span>
                  </div>
                  {socialByUser[meProfile.id] && (
                    <>
                      <button type="button" className="pf-metric-btn" onClick={() => openSocialSheet("Tus amigos", socialByUser[meProfile.id].amigos)}>
                        <b>{socialByUser[meProfile.id].amigos.length}</b>
                        <span>AMIGOS</span>
                      </button>
                      <button
                        type="button"
                        className={`pf-metric-btn ${socialByUser[meProfile.id].seguidores.length ? "has-requests" : ""}`}
                        onClick={openRequestsSheet}
                      >
                        <b>{socialByUser[meProfile.id].seguidores.length}</b>
                        <span>SOLICITUDES</span>
                      </button>
                    </>
                  )}
                </div>
                )}
              </section>

              {/* ==================== 1. MIS PROYECTOS & CANVAS (ANTES DE INVITACIONES) ==================== */}
              {meProfile.accountType !== "oyente" && (
              <section className="profile-manifold-showcase">
                <div className="pf-section-head">
                  <h2>Mis proyectos</h2>
                  <div className="pf-menu-wrap">
                    <button
                      type="button"
                      className="pf-btn icon solid"
                      aria-label="Agregar"
                      aria-expanded={profileAddMenuOpen}
                      onClick={() => {
                        sfx.tap();
                        setProfileAddMenuOpen((v) => !v);
                        setProfileSettingsOpen(false);
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </button>
                    {profileAddMenuOpen && (
                      <>
                        <div className="pf-menu-scrim" onClick={() => setProfileAddMenuOpen(false)} />
                        <div className="pf-menu" role="menu">
                          <button type="button" role="menuitem" onClick={() => { setProfileAddMenuOpen(false); sfx.open(); navigate("crear-proyecto"); }}>
                            <span>Crear proyecto</span>
                          </button>
                          <button type="button" role="menuitem" onClick={() => { setProfileAddMenuOpen(false); sfx.open(); navigate("subir"); }}>
                            <span>Subir tracks</span>
                          </button>
                          <button type="button" role="menuitem" onClick={() => { setProfileAddMenuOpen(false); sfx.open(); setImportOpen(true); }}>
                            <span>Importar carpetas o .zip</span>
                          </button>
                          <button type="button" role="menuitem" onClick={() => { setProfileAddMenuOpen(false); sfx.open(); setImportRemote(true); setImportOpen(true); }}>
                            <span>Importar desde [untitled]</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <ManifoldLibrary3D
                  projects={myProjects}
                  selectedProjectId={activeProject?.id || selectedProjectId}
                  viewMode={libraryViewMode}
                  compact={true}
                  hideSwitcher={true}
                  onChangeViewMode={(m) => setLibraryViewMode(m)}
                  onSelectProject={(proj) => setSelectedProjectId(proj.id)}
                  onDiveIntoProject={(proj) => {
                    setSelectedProjectId(proj.id);
                    setLibrarySubTab("proyectos");
                    setInsideCubeOpen(true);
                    navigate("biblioteca");
                  }}
                  onOpenCreateProject={() => navigate("crear-proyecto")}
                  onDeleteProject={handleDeleteProject}
                  dropTargetProjectId={dropTargetProjectId}
                  transferAnimation={
                    transferAnimation?.active
                      ? {
                          trackTitle: transferAnimation.track.title,
                          targetProjectId: transferAnimation.targetProjectId,
                        }
                      : null
                  }
                />
              </section>
              )}

              {/* ==================== INSTALAR LA APP (ícono en el inicio / escritorio) ==================== */}
              <InstallAppCard dismissible={false} />

              {/* ==================== GUÍA: TRAER PROYECTOS DE [UNTITLED] ==================== */}
              {meProfile.accountType !== "oyente" && (
                <a className="untitled-guide-card" href="/importar-untitled" target="_blank" rel="noopener">
                  <span className="untitled-guide-icon" aria-hidden>⇪</span>
                  <span className="untitled-guide-text">
                    <b>¿Venís de [untitled]? Traé todos tus proyectos</b>
                    <small>Guía paso a paso: instalá la extensión de El tablero (en Chrome o Edge) y traés tracks, portadas, BPM y key en un toque.</small>
                  </span>
                  <span className="untitled-guide-cta">Ver guía →</span>
                </a>
              )}

              {/* ==================== 2. INVITACIONES EXCLUSIVAS (AL FINAL DE PROYECTOS) ==================== */}
              <section className="profile-invites-bottom-section">
                <div
                  className="profile-invite-banner"
                  onClick={() => {
                    sfx.open();
                    setInviteFriendsModalOpen(true);
                  }}
                  title="Abrir mis pases de invitación"
                >
                  <div className="profile-invite-banner-left">
                    <span className="invite-banner-icon">🎟️</span>
                    <div className="invite-banner-text">
                      <b>Invitaciones exclusivas a El tablero.</b>
                      <p>
                        {meProfile.accountType === "oyente"
                          ? "Tenés 3 códigos cada 2 semanas para sumar a gente de confianza."
                          : "Tenés 3 códigos cada 2 semanas para sumar a tus artistas y productores de confianza."}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="apple-btn ghost invite-banner-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      sfx.open();
                      setInviteFriendsModalOpen(true);
                    }}
                  >
                    Ver pases
                  </button>
                </div>
              </section>
            </div>
          )}
        </motion.main>
      </AnimatePresence>

      {/* ==================== DYNAMIC ISLAND REPRODUCTOR (CONTROLES 100% CENTRADOS + SOLO TRACK/ARTISTA + SLIDER DE VOLUMEN) ==================== */}
      <AnimatePresence>
        {!playerExpanded && (
          <div className="ios-mini-player-dock">
            {remote.controlling && activeRemoteDevice && (
              <button
                type="button"
                className="remote-banner"
                onClick={() => {
                  sfx.open();
                  setDevicePickerOpen(true);
                }}
              >
                <span className="remote-banner-dot" />
                Sonando en {activeRemoteDevice.name}
              </button>
            )}
            <motion.div
              className="ios-mini-player"
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 80, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              onTouchStart={(e) => {
                if (e.touches.length === 1) {
                  miniPlayerTouchRef.current = {
                    startY: e.touches[0].clientY,
                    startX: e.touches[0].clientX,
                  };
                }
              }}
              onTouchEnd={(e) => {
                if (miniPlayerTouchRef.current && e.changedTouches.length === 1) {
                  const dy = e.changedTouches[0].clientY - miniPlayerTouchRef.current.startY;
                  const dx = Math.abs(e.changedTouches[0].clientX - miniPlayerTouchRef.current.startX);
                  // Deslizar hacia arriba en el mini-player (dy < -18px) lo abre inmediatamente
                  if (dy < -18 && dx < Math.abs(dy) * 1.5) {
                    sfx.open();
                    setPlayerExpanded(true);
                  }
                }
                miniPlayerTouchRef.current = null;
              }}
              onClick={(e) => {
                const t = e.target as HTMLElement;
                if (t.closest("button") || t.closest("input")) return;
                sfx.open();
                setPlayerExpanded(true);
              }}
            >
              {/* Barra superior de progreso interactiva (Scrubber) */}
              <MiniScrubber
                onSeek={(sec) => {
                  if (remoteCtlRef.current.controlling) remoteCtlRef.current.send({ action: "seek", sec });
                  else sfx.seek(sec);
                }}
              />

              {/* Columna Izquierda: Portada + Nombre del Track y Artista */}
              <div
                className="mini-left"
                onClick={() => {
                  sfx.open();
                  setPlayerExpanded(true);
                }}
              >
                <div
                  className="mini-art"
                  style={{
                    background: `linear-gradient(135deg, ${currentTrack.c1}, ${currentTrack.c2})`,
                  }}
                >
                  {currentProject?.coverUrl ? (
                    <img decoding="async"
                      src={currentProject.coverUrl}
                      alt={currentTrack.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }}
                    />
                  ) : (
                    <span className={isPlaying ? "spin-slow" : ""}>{currentTrack.glyph}</span>
                  )}
                </div>

                <div className="mini-meta">
                  <b>{currentTrack.title}</b>
                  {currentTrack.id !== "standby-track" && (
                    <div className="mini-meta-sub">
                      <span
                        className="mini-artist-link"
                        role="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigateToArtist(currentTrack.artist);
                        }}
                      >
                        {currentTrack.artist}
                        {currentTrack.prod ? ` · prod. ${currentTrack.prod}` : ""}
                      </span>
                      <MiniTime />
                    </div>
                  )}
                </div>
              </div>

              {/* Columna Central: Controles Play / Skip perfectamente centrados en el eje del Dynamic Island */}
              <div className="mini-controls">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => stepTrack(-1)}
                  aria-label="Anterior"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="19 20 9 12 19 4 19 20"></polygon>
                    <line x1="5" y1="19" x2="5" y2="5" stroke="currentColor" strokeWidth="3" strokeLinecap="round"></line>
                  </svg>
                </button>
                <button
                  type="button"
                  className={`mini-play-btn ${isPlaying ? "is-playing" : ""}`}
                  onClick={togglePlay}
                  aria-label="Reproducir o pausar"
                >
                  {isPlaying ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="4" width="4" height="16" rx="1.5"></rect>
                      <rect x="14" y="4" width="4" height="16" rx="1.5"></rect>
                    </svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ marginLeft: 2 }}>
                      <polygon points="6 4 20 12 6 20 6 4"></polygon>
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => stepTrack(1)}
                  aria-label="Siguiente"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 4 15 12 5 20 5 4"></polygon>
                    <line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" strokeWidth="3" strokeLinecap="round"></line>
                  </svg>
                </button>
              </div>

              {/* Columna Derecha: Slider de Volumen + Botón Expandir 3D */}
              <div className="mini-volume-wrap">
                <button
                  type="button"
                  className="mini-vol-btn"
                  onClick={handleToggleMute}
                  aria-label={muted ? "Activar sonido" : "Silenciar"}
                >
                  {muted || volume === 0 ? (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                      <line x1="23" y1="9" x2="17" y2="15"></line>
                      <line x1="17" y1="9" x2="23" y2="15"></line>
                    </svg>
                  ) : volume < 0.5 ? (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                    </svg>
                  ) : (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                    </svg>
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="apple-volume-slider"
                  style={{ ["--fill" as string]: `${(muted ? 0 : volume) * 100}%` }}
                  aria-label="Volumen"
                />
                {(remote.devices.length > 1 || googleConnected) && (
                  <button
                    type="button"
                    className={`mini-device-btn ${remote.controlling ? "is-remote" : ""}`}
                    aria-label="Elegir dispositivo"
                    title="Dispositivos"
                    onClick={(e) => {
                      e.stopPropagation();
                      sfx.open();
                      setDevicePickerOpen(true);
                    }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="13" height="10" rx="2" /><rect x="15" y="9" width="6" height="11" rx="1.5" /><path d="M7 18h5" /></svg>
                  </button>
                )}
                <button
                  type="button"
                  className="mini-expand-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    sfx.open();
                    setPlayerExpanded(true);
                  }}
                  title="Expandir reproductor visual 3D"
                  aria-label="Expandir reproductor visual 3D"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <polyline points="9 21 3 21 3 15"></polyline>
                    <line x1="21" y1="3" x2="14" y2="10"></line>
                    <line x1="3" y1="21" x2="10" y2="14"></line>
                  </svg>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== PANTALLA REPRODUCTOR 3D COMPLETA ==================== */}
      <AnimatePresence>
        {playerExpanded && (
          <UniversalPortal>
            <motion.div
              className="perf-modal-layer"
              initial={{ opacity: 0, y: "100%" }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: "100%" }}
              transition={{ type: "spring", stiffness: 280, damping: 30 }}
              onAnimationStart={() => playerDragY.set(0)}
            >
            <motion.div
              className="perf-swipe-layer"
              style={{ y: playerDragY, scale: playerDragScale, borderRadius: playerDragRadius }}
              drag="y"
              dragListener={false}
              dragControls={playerDragControls}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.9 }}
              dragMomentum={false}
              onPointerDown={startPlayerSwipe}
              onDragEnd={(_, info) => {
                if (info.offset.y > 130 || info.velocity.y > 650) {
                  sfx.close();
                  setPlayerExpanded(false);
                } else {
                  animate(playerDragY, 0, { type: "spring", stiffness: 420, damping: 34 });
                }
              }}
            >
              {PlayerComp && (
              <PlayerComp
                meId={googleConnected && !isGuest ? meProfile.id || undefined : undefined}
                track={currentTrack}
                project={
                  projects.find((p) => p.id === currentProject.id) ||
                  projects.find((p) => p.tracks.some((t) => t.id === currentTrack.id)) ||
                  activeProject ||
                  currentProject
                }
                allProjects={projects}
                isPlaying={isPlaying}
                volume={volume}
                muted={muted}
                shuffle={shuffle}
                repeatMode={repeatMode}
                likedTrackIds={likedTrackIds}
                userQueue={userQueue}
                playContext={playContext}
                onTogglePlay={togglePlay}
                onNext={() => stepTrack(1)}
                onPrev={() => stepTrack(-1)}
                onSelectTrack={(t, p) => {
                  if (playContext?.items.some((e) => e.track.id === t.id)) keepContextRef.current = true;
                  playTrack(t, p, true);
                }}
                onToggleShuffle={() => setShuffle((s) => !s)}
                onCycleRepeat={() =>
                  setRepeatMode((m) => (m === "off" ? "all" : m === "all" ? "one" : "off"))
                }
                onToggleLike={toggleLike}
                onAddToQueue={(t, p) => setUserQueue((prev) => [...prev, { track: t, project: p }])}
                onRemoveFromQueue={(idx) =>
                  setUserQueue((prev) => prev.filter((_, i) => i !== idx))
                }
                onClearQueue={() => setUserQueue([])}
                onVolumeChange={handleVolumeChange}
                onToggleMute={handleToggleMute}
                onClose={() => setPlayerExpanded(false)}
                onJumpToProject={(projId) => {
                  setPlayerExpanded(false);
                  setSelectedProjectId(projId);
                  setTab("biblioteca");
                }}
                onOpenEditTrack={() => setEditingTrack(currentTrack)}
                onRecordVideo={() =>
                  openRecorder(
                    currentTrack,
                    projects.find((p) => p.tracks.some((t) => t.id === currentTrack.id)) || currentProject
                  )
                }
                onOpenArtist={(n) => navigateToArtist(n)}
                onSaveTrack={handleSaveTrackAndClip}
                theme={theme}
                onToggleTheme={toggleTheme}
              />
              )}
            </motion.div>
            </motion.div>
          </UniversalPortal>
        )}
      </AnimatePresence>

      {/* ==================== PANTALLA / MODAL "EDITAR TRACK" ==================== */}
      <AnimatePresence>
        {editingTrack && (
          <EditTrackModal
            track={editingTrack}
            onClose={() => setEditingTrack(null)}
            onSave={handleSaveEditedTrack}
            onDelete={() => handleDeleteTrackById(editingTrack.id)}
          />
        )}
      </AnimatePresence>

      {/* ==================== MODAL "EDITAR PROYECTO & VINILO" ==================== */}
      <AnimatePresence>
        {editingProject && (
          <EditProjectModal
            project={editingProject}
            onClose={() => setEditingProject(null)}
            onSave={handleSaveEditedProject}
            onDelete={() => {
              handleDeleteProject(editingProject.id);
              setEditingProject(null);
            }}
          />
        )}
      </AnimatePresence>

      {/* ==================== MODAL "INVITACIÓN AL EP / PROYECTO" (ESTILO [untitled]) ==================== */}
      <AnimatePresence>
        {invitingProject && (
          <InviteProjectModal
            project={invitingProject}
            isOwner={Boolean(meProfile.id && invitingProject.artistId === meProfile.id)}
            canShareEdit={Boolean(meProfile.id && invitingProject.artistId === meProfile.id)}
            onCollaboratorsChanged={() => setCoauthorsRefresh((n) => n + 1)}
            onToggleVisibility={(nextVis) => {
              sfx.tick();
              updateProjectMeta(invitingProject.id, { visibility: nextVis });
            }}
            onCopiedLink={(pid) => {
              setShareCopiedId(pid);
              window.setTimeout(() => {
                setShareCopiedId((prev) => (prev === pid ? null : prev));
              }, 2600);
            }}
            onClose={() => setInvitingProjectId(null)}
            onShareDm={
              googleConnected && meProfile.id
                ? async () => {
                    const pr = invitingProject;
                    setInvitingProjectId(null);
                    setDmShare(await buildDmProject(pr));
                    setDmOpen(true);
                  }
                : undefined
            }
          />
        )}
      </AnimatePresence>

      {coverCrop.cropper}

      {/* ==================== GRABADOR "GRABARME" ==================== */}
      {recordingTrack && (
        <SnippetRecorder
          key={recordingTrack.track.id}
          track={recordingTrack.track}
          coverUrl={recordingTrack.coverUrl}
          getAudioUrl={recorderAudioUrl}
          onClose={() => setRecordingTrack(null)}
        />
      )}

      {/* ==================== MODAL "COMPARTIR TRACK" ==================== */}
      <AnimatePresence>
        {invitingTrack &&
          (() => {
            const proj = projects.find((p) => p.id === invitingTrack.projectId);
            if (!proj) return null;
            return (
              <InviteProjectModal
                project={proj}
                track={invitingTrack.track}
                isOwner={Boolean(meProfile.id && proj.artistId === meProfile.id)}
                canShareEdit={Boolean(meProfile.id && proj.artistId === meProfile.id)}
                onToggleVisibility={() => {}}
                onCopiedLink={() => {}}
                onClose={() => setInvitingTrack(null)}
                onShareDm={
                  googleConnected && meProfile.id
                    ? async () => {
                        const t = invitingTrack.track;
                        setInvitingTrack(null);
                        setDmShare(await buildDmTrack(t, proj));
                        setDmOpen(true);
                      }
                    : undefined
                }
              />
            );
          })()}
      </AnimatePresence>

      {/* ==================== MODAL "EDITAR PERFIL" ==================== */}
      <AnimatePresence>
        {editProfileOpen && (
          <EditProfileModal
            profile={meProfile}
            googleConnected={googleConnected}
            userEmail={meProfile.email}
            onOpenAuth={() => setAuthModalOpen(true)}
            onClose={() => setEditProfileOpen(false)}
            onSave={async (updated) => {
              const res = await handleSaveProfileAndHandle(updated);
              if (res.success) {
                setEditProfileOpen(false);
                sfx.drop();
              }
              return res;
            }}
          />
        )}
      </AnimatePresence>

      {/* ==================== MODAL CUENTAS / LOGIN & REGISTER CON GOOGLE ==================== */}
      <AnimatePresence>
        {authModalOpen && (
          <GoogleAuthModal
            profile={meProfile}
            connected={googleConnected}
            onClose={() => setAuthModalOpen(false)}
            onSaveProfile={handleSaveProfileAndHandle}
            onSignOut={async () => {
              try {
                await supabase.auth.signOut({ scope: "local" });
              } catch {}
              setGoogleConnected(false);
              setAuthModalOpen(false);
              sfx.drop();
            }}
          />
        )}
      </AnimatePresence>

      {/* ==================== MODO EXPLORAR: "SUSCRIBITE" ==================== */}
      <AnimatePresence>
        {isGuest && guestCta && (
          <UniversalPortal>
            <motion.div
              className="move-sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setGuestCta(null)}
            >
              <motion.div
                className="move-sheet guest-cta-sheet"
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="move-sheet-grabber" aria-hidden />
                <span className="guest-lock-icon big" aria-hidden>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                </span>
                <h3>Suscribite a El tablero.</h3>
                <p>{guestCta}</p>
                <div className="guest-cta-actions">
                  <button type="button" className="pf-btn primary" onClick={openSubscribe}>
                    Suscribirme
                  </button>
                  <button type="button" className="pf-btn" onClick={() => setGuestCta(null)}>
                    Seguir explorando
                  </button>
                </div>
              </motion.div>
            </motion.div>
          </UniversalPortal>
        )}
      </AnimatePresence>

      {/* ==================== MODO EXPLORAR: PERFIL DE ARTISTA (primeros 5 tracks) ==================== */}
      <AnimatePresence>
        {isGuest && guestArtist &&
          (() => {
            const a = guestArtist;
            const owned = boardProjects.filter(
              (p) => p.artistId === a.id || p.artist.toLowerCase().includes(a.name.toLowerCase())
            );
            const rows = owned.flatMap((p) => p.tracks.map((t) => ({ t, p })));
            return (
              <UniversalPortal>
                <motion.div
                  className="move-sheet-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setGuestArtist(null)}
                >
                  <motion.div
                    className="move-sheet guest-artist-sheet"
                    initial={{ y: 40, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 40, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="move-sheet-grabber" aria-hidden />
                    <div className="guest-artist-head">
                      <div className="guest-artist-avatar" style={{ background: a.color }}>
                        {a.avatarUrl ? <img decoding="async" src={a.avatarUrl} alt={a.name} /> : a.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <span className="mono-tag">{[a.role, a.zone].filter(Boolean).join(" · ") || "ARTISTA"}</span>
                        <h3>
                          {a.name} <em>{a.handle}</em>
                        </h3>
                        {a.bio && <p>{a.bio}</p>}
                      </div>
                    </div>
                    {rows.length === 0 ? (
                      <p className="move-sheet-empty">Todavía no publicó tracks.</p>
                    ) : (
                      <div className="guest-artist-tracks">
                        {rows.slice(0, GUEST_FREE_TRACKS + 3).map(({ t, p }, i) => {
                          const locked = i >= GUEST_FREE_TRACKS;
                          const active = currentTrack.id === t.id && isPlaying;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              className={`guest-artist-track ${locked ? "is-guest-locked" : ""} ${active ? "is-playing" : ""}`}
                              onClick={() => {
                                if (locked) {
                                  setGuestArtist(null);
                                  setGuestCta(`Suscribite para escuchar todo lo de ${a.name}.`);
                                  return;
                                }
                                playTrack(t, p, false);
                              }}
                            >
                              <span
                                className="guest-artist-track-art"
                                style={{
                                  background: p.coverUrl
                                    ? `url(${p.coverUrl}) center / cover no-repeat`
                                    : `linear-gradient(135deg, ${t.c1}, ${t.c2})`,
                                }}
                              >
                                {locked ? "🔒" : active ? "❚❚" : "▶"}
                              </span>
                              <span className="guest-artist-track-meta">
                                <b>{t.title}</b>
                                <small>{p.title}</small>
                              </span>
                              {!locked && <span className="guest-preview-tag">25 s</span>}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="guest-cta-actions">
                      <button type="button" className="pf-btn primary" onClick={openSubscribe}>
                        Suscribirme para escuchar completo
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              </UniversalPortal>
            );
          })()}
      </AnimatePresence>

      {/* ==================== AVISOS PUNTUALES (pop-up al entrar) ==================== */}
      <UserNotices meId={!isGuest && googleConnected && meProfile.id ? meProfile.id : null} />

      {/* ==================== MENSAJES DIRECTOS ==================== */}
      {!isGuest && googleConnected && meProfile.id && (
        <UniversalPortal>
          <DirectMessages
            open={dmOpen}
            onClose={() => {
              setDmOpen(false);
              setDmShare(null);
            }}
            meId={meProfile.id}
            threads={dm.threads}
            reloadInbox={dm.reload}
            lastIncoming={dm.lastIncoming}
            startWith={dmStartWith}
            onStartedWith={clearDmStart}
            pendingShare={dmShare}
            onShareDone={() => setDmShare(null)}
            onPlayTrack={(t) => {
              if (t.kind === "project") {
                const pr = projects.find((x) => x.id === t.projectId);
                if (pr) {
                  setDmOpen(false);
                  navigateToProject(pr.id);
                } else if (t.url) window.location.href = t.url;
                return;
              }
              const found = findTrackAnywhere(t.trackId, t.projectId);
              if (found) {
                playTrack(found.track, found.project, false);
                return;
              }
              if (t.url) window.location.href = t.url;
            }}
            onOpenProfile={(handle) => {
              const prof = findArtistProfile(handle);
              if (prof) {
                setDmOpen(false);
                openArtistProfile(prof);
              }
            }}
          />
        </UniversalPortal>
      )}

      {/* ==================== ACTIVIDAD DE AMIGOS ==================== */}
      {!isGuest && googleConnected && meProfile.id && (
        <UniversalPortal>
          <FriendsActivity
            open={friendsOpen}
            onClose={() => toggleFriends(false)}
            isAdmin={isAdmin}
            share={shareActivity}
            onShareChange={(v) => {
              setShareActivity(v);
              try {
                localStorage.setItem(SHARE_KEY, v ? "1" : "0");
              } catch {}
            }}
            onOpenProfile={(handle) => {
              const prof = findArtistProfile(handle);
              if (prof) {
                if (window.innerWidth < 1100) toggleFriends(false);
                openArtistProfile(prof);
              }
            }}
            onPlay={(trackId, projectId) => {
              const found = findTrackAnywhere(trackId, projectId || undefined);
              if (!found) return false;
              playTrack(found.track, found.project, false);
              return true;
            }}
          />
        </UniversalPortal>
      )}

      {/* ==================== DISPOSITIVOS (control remoto) ==================== */}
      <AnimatePresence>
        {devicePickerOpen && (
          <UniversalPortal>
            <motion.div
              className="move-sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDevicePickerOpen(false)}
            >
              <motion.div
                className="move-sheet device-sheet"
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="move-sheet-grabber" aria-hidden />
                <div className="move-sheet-head">
                  <div>
                    <span className="mono-tag">DISPOSITIVOS</span>
                    <h3>¿Dónde suena?</h3>
                  </div>
                </div>
                <ul className="device-list">
                  {remote.devices.map((d) => {
                    const isActive = remote.activeDeviceId ? d.deviceId === remote.activeDeviceId : d.isMe;
                    return (
                      <li key={d.deviceId}>
                        <button
                          type="button"
                          className={`device-item ${isActive ? "is-active" : ""}`}
                          onClick={() => {
                            if (isActive) {
                              setDevicePickerOpen(false);
                              return;
                            }
                            transferPlayback(d.deviceId);
                          }}
                        >
                          <span className="device-icon" aria-hidden>
                            {d.kind === "tv" ? (
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2.5" y="4" width="19" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
                            ) : (
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="13" height="10" rx="2" /><rect x="15" y="9" width="6" height="11" rx="1.5" /><path d="M7 18h5" /></svg>
                            )}
                          </span>
                          <span className="device-meta">
                            <b>{d.isMe ? `Este dispositivo (${d.name})` : d.name}</b>
                            <small>{isActive ? (isPlaying ? "Sonando acá" : "Activo") : "Tocá para pasar la música acá"}</small>
                          </span>
                          {isActive && <span className="device-eq" aria-hidden><i /><i /><i /></span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {!tvPairOpen ? (
                  <button type="button" className="device-tv-link" onClick={() => setTvPairOpen(true)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2.5" y="4" width="19" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
                    Vincular una tele
                  </button>
                ) : (
                  <form
                    className="device-tv-pair"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void pairTv(tvCode);
                    }}
                  >
                    <p>
                      En la tele abrí <b>eltablero.blog/tv</b> (o la app de El tablero) y escribí el código que aparece. También podés escanear el QR con la cámara.
                    </p>
                    <div className="device-tv-row">
                      <input
                        value={tvCode}
                        onChange={(e) => {
                          setTvCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
                          setTvPairStatus(null);
                        }}
                        placeholder="CÓDIGO"
                        inputMode="text"
                        autoCapitalize="characters"
                        autoComplete="off"
                        maxLength={6}
                        aria-label="Código de la tele"
                      />
                      <button type="submit" disabled={tvCode.length !== 6 || tvPairStatus === "sending"}>
                        {tvPairStatus === "sending" ? "…" : "Vincular"}
                      </button>
                    </div>
                    {tvPairStatus === "ok" && <small className="is-ok">¡Listo! La tele ya aparece en la lista: tocala para pasar la música.</small>}
                    {tvPairStatus === "fail" && <small className="is-fail">No encontré esa tele. Fijate el código (y que la pantalla siga abierta).</small>}
                  </form>
                )}
                {remote.devices.some((d) => d.kind === "tv") && (
                  <button type="button" className="device-tv-unlink" onClick={() => void unlinkAllTvs()}>
                    Desconectar todas las teles
                  </button>
                )}
              </motion.div>
            </motion.div>
          </UniversalPortal>
        )}
      </AnimatePresence>

      {/* ==================== PERFIL DE OTRO ARTISTA ==================== */}
      <AnimatePresence>
        {viewingArtist &&
          (() => {
            const a = viewingArtist;
            const nameLc = (a.name || "").toLowerCase();
            const own = [...projects]
              .filter(
                (p) =>
                  !p.id.startsWith("__") &&
                  (p.artistId === a.id || (p.coauthors || []).some((c) => c.toLowerCase() === nameLc)) &&
                  (p.visibility === "public" || p.visibility === "friends" || Boolean(projectInvites[p.id]))
              )
              .sort((x, y) => new Date(y.createdAt || 0).getTime() - new Date(x.createdAt || 0).getTime());
            const releases = DEMO_PROJECTS.filter(
              (d) =>
                !own.some((o) => o.title.toLowerCase() === d.title.toLowerCase()) &&
                d.artist.toLowerCase().split(/\s*(?:·|,|&| x )\s*/).includes(nameLc)
            );
            const tracks = own.flatMap((p) => p.tracks.map((t) => ({ t, p })));
            return (
              <UniversalPortal>
                <motion.div
                  className="artist-page"
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 24 }}
                  transition={{ type: "spring", stiffness: 340, damping: 32 }}
                >
                  <div className="artist-page-inner">
                    <button type="button" className="pf-btn artist-page-back" onClick={closeArtistProfile}>
                      ← Volver
                    </button>
                    <header className="artist-page-head">
                      <div className="artist-page-avatar" style={{ background: a.color }}>
                        {a.avatarUrl ? <img decoding="async" src={a.avatarUrl} alt={a.name} /> : a.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="artist-page-copy">
                        <span className="mono-tag">{[a.role, a.zone].filter(Boolean).join(" · ") || "ARTISTA"}</span>
                        <h1>
                          {a.name} <em>{a.handle}</em>
                        </h1>
                        {a.bio && <p>{a.bio}</p>}
                        <div className="artist-page-stats">
                          <span>
                            <b>{own.length + releases.length}</b> proyectos
                          </span>
                          <span>
                            <b>{tracks.length}</b> tracks
                          </span>
                        </div>
                        {(() => {
                          const l = socialByUser[a.id];
                          const rel = relationWith(a.id);
                          if (!l) return null;
                          const friends = rel.iFollow && rel.followsMe;
                          const label = friends ? "Amigos ✓" : rel.iFollow ? "Solicitud enviada" : rel.followsMe ? "Aceptar solicitud" : "Agregar amigo";
                          return (
                            <>
                              <div className="artist-page-social">
                                <button type="button" onClick={() => openSocialSheet(`Amigos de ${a.name}`, l.amigos)}>
                                  <b>{l.amigos.length}</b> amigos
                                </button>

                              </div>
                              {googleConnected && meProfile.id && (
                                <div className="artist-page-actions">
                                  <button
                                    type="button"
                                    className={`pf-btn ${rel.iFollow ? "" : "primary"} follow-btn`}
                                    disabled={followBusy}
                                    onClick={() =>
                                      void friendAction(a.id, friends ? "remove" : rel.iFollow ? "cancel" : "add", a.name)
                                    }
                                    title={friends ? "Tocá para eliminar de tus amigos" : rel.iFollow ? "Tocá para cancelar la solicitud" : undefined}
                                  >
                                    {followBusy ? "…" : label}
                                  </button>
                                  {rel.followsMe && !rel.iFollow && (
                                    <button type="button" className="pf-btn" disabled={followBusy} onClick={() => void friendAction(a.id, "reject")}>
                                      Rechazar
                                    </button>
                                  )}
                                  {a.id && a.id !== meProfile.id && (
                                    <button
                                      type="button"
                                      className="pf-btn dm-profile-btn"
                                      onClick={() => {
                                        sfx.open();
                                        setDmStartWith({ id: a.id, handle: a.handle, name: a.name, avatar_url: a.avatarUrl || null });
                                        setDmOpen(true);
                                      }}
                                    >
                                      Mensaje
                                    </button>
                                  )}
                                  {rel.followsMe && !rel.iFollow && <small className="follows-you">Te mandó una solicitud de amistad</small>}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </header>

                    {own.length + releases.length > 0 && (
                      <section>
                        <h2 className="artist-page-h2">Proyectos</h2>
                        <div className="artist-page-grid">
                          {own.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              className="artist-page-card"
                              onClick={() => {
                                sfx.open();
                                setViewingArtist(null);
                                setSelectedProjectId(p.id);
                                setLibrarySubTab("proyectos");
                                setInsideCubeOpen(true);
                                navigate("biblioteca");
                              }}
                            >
                              <span
                                className="artist-page-cover"
                                style={{
                                  background: p.coverUrl
                                    ? `url(${p.coverUrl}) center / cover no-repeat`
                                    : `linear-gradient(135deg, ${p.c1}, ${p.c2})`,
                                }}
                              />
                              <b>{p.title}</b>
                              <small>
                                {p.type} · {p.tracks.length} {p.tracks.length === 1 ? "track" : "tracks"}
                              </small>
                            </button>
                          ))}
                          {releases.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              className="artist-page-card"
                              onClick={() => p.spotifyUrl && window.open(p.spotifyUrl, "_blank", "noopener,noreferrer")}
                            >
                              <span
                                className="artist-page-cover"
                                style={{ background: p.coverUrl ? `url(${p.coverUrl}) center / cover no-repeat` : "#111" }}
                              />
                              <b>{p.title}</b>
                              <small>{p.type} · Spotify ↗</small>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                    {tracks.length > 0 && (
                      <section>
                        <h2 className="artist-page-h2">Tracks</h2>
                        <div className="artist-page-tracks">
                          {tracks.map(({ t, p }, i) => {
                            const active = currentTrack.id === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                className={`artist-page-track ${active ? "is-playing" : ""}`}
                                onClick={() => playTrack(t, p, false)}
                              >
                                <span className="artist-page-track-num">{active && isPlaying ? "❚❚" : i + 1}</span>
                                <span
                                  className="artist-page-track-art"
                                  style={{ background: p.coverUrl ? `url(${p.coverUrl}) center / cover no-repeat` : `linear-gradient(135deg, ${t.c1}, ${t.c2})` }}
                                />
                                <span className="artist-page-track-meta">
                                  <b>{t.title}</b>
                                  <small>{p.title}</small>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    {own.length + releases.length === 0 && (
                      <p className="artist-page-empty">Todavía no publicó proyectos.</p>
                    )}
                  </div>
                </motion.div>
              </UniversalPortal>
            );
          })()}
      </AnimatePresence>

      {/* ==================== IMPORTAR CARPETAS / ZIP (ej. lo bajado de [untitled]) ==================== */}
      {importOpen && (
        <ImportFoldersModal
          meProfile={meProfile}
          existingCount={projects.length}
          remote={importRemote ? "untitled" : undefined}
          onClose={() => {
            setImportOpen(false);
            setImportRemote(false);
          }}
          onImport={(created) => {
            // Si ya había un proyecto tuyo con el mismo nombre y SIN tracks (ej. una importación que se cortó),
            // se reusa ese en vez de duplicarlo
            setProjects((prev) => {
              const used = new Set<string>();
              const fixed = created.map((c) => {
                const empty = prev.find(
                  (p) =>
                    !used.has(p.id) &&
                    p.artistId === meProfile.id &&
                    p.tracks.length === 0 &&
                    p.title.trim().toLowerCase() === c.title.trim().toLowerCase()
                );
                if (!empty) return c;
                used.add(empty.id);
                return { ...c, id: empty.id, createdAt: empty.createdAt || c.createdAt, visibility: empty.visibility || c.visibility };
              });
              return [...fixed, ...prev.filter((p) => !used.has(p.id))];
            });
            setImportOpen(false);
            setImportRemote(false);
            setSelectedProjectId(created[0]?.id || "");
            setInsideCubeOpen(false);
            setLibrarySubTab("proyectos");
            navigate("biblioteca");
          }}
        />
      )}

      {/* ==================== LISTA DE AMIGOS / SEGUIDORES / SEGUIDOS ==================== */}
      <AnimatePresence>
        {socialSheet && (
          <UniversalPortal>
            <motion.div
              className="move-sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSocialSheet(null)}
            >
              <motion.div
                className="move-sheet social-sheet"
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="move-sheet-grabber" aria-hidden />
                <div className="move-sheet-head">
                  <h3>{socialSheet.title}</h3>
                  <button type="button" className="pf-btn" onClick={() => setSocialSheet(null)}>
                    Cerrar
                  </button>
                </div>
                {socialSheet.mode === "requests" && socialSheet.people.length === 0 && (
                  <p className="move-sheet-empty">No tenés solicitudes pendientes.</p>
                )}
                {socialSheet.people.length === 0 ? (
                  socialSheet.mode === "requests" ? null : <p className="move-sheet-empty">Todavía nadie.</p>
                ) : (
                  <ul className="social-list">
                    {socialSheet.people.map((p) => (
                      <li key={p.userId}>
                        <button
                          type="button"
                          onClick={() => {
                            const prof =
                              [meProfile, ...communityArtists].find((x) => x.id === p.userId) ||
                              ({ ...EMPTY_ME_PROFILE, id: p.userId, name: p.name, handle: p.handle, avatarUrl: p.avatarUrl } as ArtistProfile);
                            setSocialSheet(null);
                            openArtistProfile(prof);
                          }}
                        >
                          <span className="collab-avatar">
                            {p.avatarUrl ? <img decoding="async" src={p.avatarUrl} alt="" /> : (p.name || p.handle).charAt(0).toUpperCase()}
                          </span>
                          <span className="collab-name">
                            <b>{p.name}</b> <em>{p.handle}</em>
                          </span>
                        </button>
                        {socialSheet.mode === "requests" && (
                          <span className="friend-req-actions">
                            <button type="button" className="pf-btn primary" disabled={followBusy} onClick={() => void friendAction(p.userId, "add")}>
                              Aceptar
                            </button>
                            <button type="button" className="pf-btn" disabled={followBusy} onClick={() => void friendAction(p.userId, "reject")}>
                              Rechazar
                            </button>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {socialSheet.mode === "requests" && (socialSheet.sent?.length || 0) > 0 && (
                  <>
                    <p className="friend-req-sub">Enviadas (esperando respuesta)</p>
                    <ul className="social-list">
                      {socialSheet.sent!.map((p) => (
                        <li key={p.userId}>
                          <span className="friend-req-person">
                            <span className="collab-avatar">
                              {p.avatarUrl ? <img decoding="async" src={p.avatarUrl} alt="" /> : (p.name || p.handle).charAt(0).toUpperCase()}
                            </span>
                            <span className="collab-name">
                              <b>{p.name}</b> <em>{p.handle}</em>
                            </span>
                          </span>
                          <span className="friend-req-actions">
                            <button type="button" className="pf-btn" disabled={followBusy} onClick={() => void friendAction(p.userId, "cancel")}>
                              Cancelar
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </motion.div>
            </motion.div>
          </UniversalPortal>
        )}
      </AnimatePresence>

      {/* ==================== PORTADA EN GRANDE ==================== */}
      <AnimatePresence>
        {coverLightbox && (
          <UniversalPortal>
            <motion.div
              className="cover-lightbox"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCoverLightbox(null)}
            >
              <motion.div
                className="cover-lightbox-art"
                initial={{ scale: 0.86, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.92, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 28 }}
                style={
                  coverLightbox.url
                    ? undefined
                    : { background: `linear-gradient(135deg, ${coverLightbox.c1 || "#141418"}, ${coverLightbox.c2 || "#2d2f3d"})` }
                }
              >
                {coverLightbox.url ? (
                  <img decoding="async" src={coverLightbox.url} alt={coverLightbox.title} />
                ) : (
                  <strong>{coverLightbox.title}</strong>
                )}
              </motion.div>
              <button type="button" className="cover-lightbox-close" aria-label="Cerrar" onClick={() => setCoverLightbox(null)}>
                ✕
              </button>
            </motion.div>
          </UniversalPortal>
        )}
      </AnimatePresence>

      {/* ==================== TOAST "MOVIDO A …" CON PARTÍCULAS ==================== */}
      <AnimatePresence>
        {moveToast && (
          <UniversalPortal>
            <motion.div
              key={moveToast.key}
              className="move-toast"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 24, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 420, damping: 26 }}
            >
              <span className="move-toast-burst" aria-hidden>
                {Array.from({ length: 18 }).map((_, i) => (
                  <i
                    key={i}
                    style={
                      {
                        "--a": `${(360 / 18) * i + ((i * 37) % 11)}deg`,
                        "--d": `${34 + ((i * 53) % 30)}px`,
                        "--s": `${3 + (i % 3)}px`,
                        "--c": ["#22c55e", "#e11d48", "#0284c7", "#ca8a04", "#9333ea", "#ffffff"][i % 6],
                        "--t": `${(i % 4) * 0.025}s`,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </span>
              <span
                className="move-toast-cover"
                style={{
                  background: moveToast.coverUrl
                    ? `url(${moveToast.coverUrl}) center / cover no-repeat`
                    : `linear-gradient(135deg, ${moveToast.c1 || "#222"} 0%, ${moveToast.c2 || "#555"} 100%)`,
                }}
              >
                <span className="move-toast-check">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12.5l4.2 4.2L19 7" />
                  </svg>
                </span>
              </span>
              <span className="move-toast-text">
                <small>Movido a</small>
                <b>{moveToast.title}</b>
              </span>
            </motion.div>
          </UniversalPortal>
        )}
      </AnimatePresence>

      {/* ==================== HOJA "MOVER A OTRO PROYECTO" (tapas: un toque y se mueve) ==================== */}
      <AnimatePresence>
        {moveTrackSheet && (
          <UniversalPortal>
            <motion.div
              className="move-sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMoveTrackSheet(null)}
            >
              <motion.div
                className="move-sheet"
                role="dialog"
                aria-label="Mover track a otro proyecto"
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="move-sheet-grabber" aria-hidden />
                <div className="move-sheet-head">
                  <div>
                    <span className="mono-tag">MOVER TRACK</span>
                    <h3>
                      Mover <b>{moveTrackSheet.track.title}</b> a…
                    </h3>
                  </div>
                  <button type="button" className="pf-btn" onClick={() => setMoveTrackSheet(null)}>
                    Cancelar
                  </button>
                </div>
                {myProjects.filter((p) => p.id !== moveTrackSheet.sourceProjectId).length === 0 ? (
                  <p className="move-sheet-empty">No tenés otros proyectos todavía.</p>
                ) : (
                  <div className="move-sheet-grid">
                    {myProjects
                      .filter((p) => p.id !== moveTrackSheet.sourceProjectId)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="move-sheet-item"
                          onClick={() => {
                            moveTrackTo(moveTrackSheet.sourceProjectId, moveTrackSheet.track.id, p.id);
                            setMoveTrackSheet(null);
                          }}
                        >
                          <span
                            className="move-sheet-cover"
                            style={{
                              background: p.coverUrl
                                ? `url(${p.coverUrl}) center / cover no-repeat`
                                : `linear-gradient(135deg, ${p.c1} 0%, ${p.c2} 100%)`,
                            }}
                          />
                          <b>{p.title}</b>
                          <small>
                            {p.tracks.length} {p.tracks.length === 1 ? "track" : "tracks"}
                          </small>
                        </button>
                      ))}
                  </div>
                )}
              </motion.div>
            </motion.div>
          </UniversalPortal>
        )}
      </AnimatePresence>

      {/* ==================== MODAL INVITAR AMIGOS (3 CÓDIGOS CADA 2 SEMANAS) ==================== */}
      <AnimatePresence>
        {inviteFriendsModalOpen && (
          <InviteFriendsModal
            profile={meProfile}
            onClose={() => setInviteFriendsModalOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* ==================== MODAL DE BIENVENIDA POR LINK DE INVITACIÓN ==================== */}
      <AnimatePresence>
        {welcomeInvite && !googleConnected && (
          <WelcomeInviteModal
            code={welcomeInvite.code}
            creatorHandle={welcomeInvite.creatorHandle}
            creatorName={welcomeInvite.creatorName}
            onAccept={() => {
              setWelcomeInvite(null);
              setAuthModalOpen(true);
            }}
            onClose={() => setWelcomeInvite(null)}
          />
        )}
      </AnimatePresence>

      {/* ==================== LANDING SOBRE LA APP (solo si se abre /landing con sesión) ==================== */}
      <AnimatePresence>
        {showLanding && <LandingScene onOpenGoogleAuth={() => setShowLanding(false)} />}
      </AnimatePresence>

      {syncStatus !== "idle" && (
        <button
          type="button"
          className={`sync-pill ${syncStatus}`}
          onClick={() => syncStatus === "error" && setProjects((p) => [...p])}
        >
          {syncStatus === "saving" ? "Guardando…" : "No se pudo guardar en la nube · reintentar"}
        </button>
      )}

      {/* ==================== ARRASTRAR UN TRACK: bandeja de proyectos arriba + tarjeta que sigue al dedo ==================== */}
      {draggedTrack && insideCubeOpen && (() => {
        const targets = myProjects.filter((p) => p.id !== draggedTrack.sourceProjectId && p.id !== LIKED_PROJECT_ID);
        const over = targets.find((p) => p.id === dropTargetProjectId);
        return (
          <div className="track-move-tray" role="region" aria-label="Mover a otro proyecto">
            <span className="track-move-tray-title">
              {targets.length === 0
                ? "No tenés otros proyectos"
                : over
                ? <>Soltá para mover a <b>{over.title}</b></>
                : "Llevalo a otro proyecto"}
            </span>
            {targets.length > 0 && (
              <div className="track-move-tray-list">
                {targets.map((p) => (
                  <div
                    key={p.id}
                    data-move-target-id={p.id}
                    className={`track-move-target ${dropTargetProjectId === p.id ? "is-over" : ""}`}
                  >
                    <span
                      className="track-move-target-cover"
                      style={{
                        background: p.coverUrl
                          ? `url(${p.coverUrl}) center / cover no-repeat`
                          : `linear-gradient(135deg, ${p.c1} 0%, ${p.c2} 100%)`,
                      }}
                    />
                    <small>{p.title}</small>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}
      {draggedTrack && (
        <div
          className={`track-drag-proxy ${dropTargetProjectId ? "is-over-target" : ""}`}
          style={{ transform: `translate3d(${dragPointer.x}px, ${dragPointer.y}px, 0) translate(-50%, 26px)` }}
        >
          <span
            className="track-drag-proxy-cover"
            style={{
              background: `url(${draggedTrack.track.coverUrl || activeProject?.coverUrl || "/covers/chickennugget.jpg"}) center / cover no-repeat`,
            }}
          />
          <span className="track-drag-proxy-info">
            <b>{draggedTrack.track.title}</b>
            <small>{draggedTrack.track.artist} · {draggedTrack.track.bpm} BPM</small>
          </span>
        </div>
      )}
    </div>
  );
}

/* ==================== COMPONENTE: PANTALLA EDITAR TRACK ==================== */
/** Íconos de privacidad: planeta (público), dos personas (amigos), candado (solo yo) */
function VisibilityIcon({ v, size = 13 }: { v?: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (v === "public")
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" />
      </svg>
    );
  if (v === "friends")
    return (
      <svg {...common}>
        <circle cx="9" cy="8" r="3.2" />
        <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
        <circle cx="17" cy="9" r="2.6" />
        <path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5" />
      </svg>
    );
  return (
    <svg {...common}>
      <rect x="4" y="11" width="16" height="10" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

/** Selector de privacidad: Público · Amigos · Solo yo */
function VisibilityPills({ value, onChange }: { value?: string; onChange: (v: ProjectVisibility) => void }) {
  const cur = (value === "public" || value === "friends" ? value : "private") as ProjectVisibility;
  return (
    <div className="seg-pills visibility-pills" role="radiogroup" aria-label="Privacidad">
      {(["public", "friends", "private"] as ProjectVisibility[]).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={cur === v}
          className={cur === v ? "on" : ""}
          title={VISIBILITY_HINT[v]}
          onClick={() => {
            sfx.tick();
            onChange(v);
          }}
        >
          <VisibilityIcon v={v} />
          <span>{VISIBILITY_LABEL[v]}</span>
        </button>
      ))}
    </div>
  );
}

function UniversalPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (mounted && typeof document !== "undefined") return createPortal(children, document.body);
  return null;
}

/**
 * En celular la hoja del proyecto es `position: fixed` a pantalla completa. Si queda dentro de un
 * ancestro con transform/filter (animaciones de página), el navegador la recorta al alto del ancestro
 * y se ve la pantalla vacía. Por eso en <= 720px se monta directo en <body>.
 */
function MobileSheetPortal({ children }: { children: ReactNode }) {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 720px)");
    const sync = () => setMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  if (mobile && typeof document !== "undefined") return createPortal(children, document.body);
  return <>{children}</>;
}

function EditTrackModal({
  track,
  onClose,
  onSave,
  onDelete,
}: {
  track: Track;
  onClose: () => void;
  onSave: (t: Track) => void;
  onDelete: () => void;
}) {
  const prodExample = useProducerExample(2);
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist);
  const [feat, setFeat] = useState(track.feat || "");
  const [prod, setProd] = useState(track.prod || "");
  const [bpm, setBpm] = useState(track.bpm);
  const [musicalKey, setMusicalKey] = useState(track.key);
  const [version, setVersion] = useState(track.version);
  const [note, setNote] = useState(track.note || "");
  const [c2, setC2] = useState(track.c2);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | undefined>(track.customAudioUrl);

  return (
    <motion.div
      className="apple-modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="apple-modal-card edit-track-card"
        initial={{ scale: 0.94, y: 16 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="mono-tag">EDITAR TRACK</span>
            <h3>{title || "Track"}</h3>
          </div>
          <button type="button" className="apple-btn ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>

        <div className="modal-form-grid edit-track-grid">
          <label className="modal-field et-title">
            <span>TÍTULO</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="modal-field">
            <span>ARTISTA</span>
            <input value={artist} onChange={(e) => setArtist(e.target.value)} />
          </label>
          <label className="modal-field">
            <span>FEAT.</span>
            <input value={feat} onChange={(e) => setFeat(e.target.value)} placeholder="ej. eyebags" />
          </label>
          <label className="modal-field">
            <span>PROD.</span>
            <input value={prod} onChange={(e) => setProd(e.target.value)} placeholder={prodExample} />
          </label>
          <label className="modal-field">
            <span>BPM</span>
            <input type="number" value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
          </label>
          <label className="modal-field">
            <span>KEY</span>
            <input value={musicalKey} onChange={(e) => setMusicalKey(e.target.value)} placeholder="ej. F#m" />
          </label>
          <label className="modal-field">
            <span>VERSIÓN</span>
            <input type="number" value={version} onChange={(e) => setVersion(Number(e.target.value))} />
          </label>
          <label className="modal-field et-color">
            <span>COLOR</span>
            <div className="color-dots">
              {["#e11d48", "#0284c7", "#ca8a04", "#65a30d", "#7e22ce", "#14b8a6"].map((col) => (
                <button
                  key={col}
                  type="button"
                  style={{ background: col }}
                  className={c2 === col ? "on" : ""}
                  onClick={() => setC2(col)}
                />
              ))}
            </div>
          </label>

          <div className="modal-field full et-files">
            <label className="et-file-btn">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
              <span>Reemplazar audio</span>
              <input
                type="file"
                hidden
                accept=".wav,.mp3,.m4a,.flac,.aac,.ogg,.aiff,.alac,.opus,audio/wav,audio/x-wav,audio/wave,audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/aac,audio/flac,application/octet-stream"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setCustomAudioUrl(URL.createObjectURL(f));
                    const res = await analyzeAudioFile(f);
                    setBpm(res.bpm);
                    setMusicalKey(res.key);
                  }
                }}
              />
            </label>
          </div>

          <label className="modal-field full">
            <span>NOTAS</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ej. sub más seco, falta automatizar delay del outro..."
            />
          </label>
        </div>

        <div className="modal-foot">
          <button
            type="button"
            className="apple-btn ghost danger-trash-btn"
            onClick={onDelete}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <TrashIcon /> Eliminar track
            </span>
          </button>
          <div className="row-actions">
            <button type="button" className="apple-btn ghost" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="apple-btn primary"
              onClick={() =>
                onSave({
                  ...track,
                  title,
                  artist,
                  feat: feat.trim() || undefined,
                  prod: prod.trim() || undefined,
                  bpm: Number(bpm) || track.bpm,
                  key: musicalKey || track.key,
                  version: Number(version) || track.version,
                  note: note.trim() || undefined,
                  c2,
                  accent: c2,
                  customAudioUrl,
                })
              }
            >
              Guardar
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ==================== COMPONENTE: MODAL EDITAR PROYECTO & VINILO ==================== */
function EditProjectModal({
  project,
  onClose,
  onSave,
  onDelete,
}: {
  project: Project;
  onClose: () => void;
  onSave: (p: Project) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(project.title);
  const [artist, setArtist] = useState(project.artist);
  const [visibility, setVisibility] = useState<ProjectVisibility>((project.visibility as ProjectVisibility) || "private");
  const [description, setDescription] = useState(project.description || "");
  const [coverUrl, setCoverUrl] = useState<string | undefined>(project.coverUrl);
  const [zone, setZone] = useState(project.zone || "Mendoza");
  const [visualsBy, setVisualsBy] = useState(project.visualsBy === "2kolorstudio");
  const coverCrop = useCoverCrop();

  return (
    <motion.div
      className="apple-modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="apple-modal-card"
        initial={{ scale: 0.94, y: 16 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="mono-tag">PROYECTO</span>
            <h3>Editar proyecto</h3>
          </div>
          <button type="button" className="apple-btn ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>

        <div className="modal-form-grid">
          <label className="modal-field">
            <span>NOMBRE DEL PROYECTO</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </label>
          <label className="modal-field">
            <span>ARTISTA O CREW</span>
            <input value={artist} onChange={(e) => setArtist(e.target.value)} required />
          </label>
          <div className="modal-field full">
            <span>PRIVACIDAD</span>
            <div style={{ marginTop: 6 }}>
              <VisibilityPills value={visibility} onChange={setVisibility} />
            </div>
          </div>
          <label className="modal-field">
            <span>ZONA</span>
            <input value={zone} onChange={(e) => setZone(e.target.value)} />
          </label>

          <label className="modal-field full">
            <span>ARTWORK</span>
            <div style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 6 }}>
              {coverUrl ? (
                <img decoding="async"
                  src={coverUrl}
                  alt={title}
                  style={{ width: 64, height: 64, borderRadius: 8, objectFit: "cover", border: "1px solid rgba(255,255,255,0.2)" }}
                />
              ) : (
                <div style={{ width: 64, height: 64, borderRadius: 8, background: "#1c1d24", display: "grid", placeItems: "center" }}>
                  <DiscIcon size={28} />
                </div>
              )}
              <div style={{ flex: 1 }}>
                <input
                  type="file"
                  accept="image/*,.png,.jpg,.jpeg,.webp,.gif"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) coverCrop.pick(f, setCoverUrl);
                    e.target.value = "";
                  }}
                />
                {coverCrop.cropper}
              </div>
            </div>
          </label>

          <label className="modal-field full">
            <span>DESCRIPCIÓN</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Descripción (opcional)"
            />
          </label>
          <label className="modal-field full visuals-credit-field">
            <span>VISUALES</span>
            <span className="visuals-credit-check">
              <input type="checkbox" checked={visualsBy} onChange={(e) => setVisualsBy(e.target.checked)} />
              <span>
                Los visuales (tapa, canvas o video) los hizo <b>2kolorstudio</b>
                <small>Aparece un sello en el proyecto y entra en la página del estudio.</small>
              </span>
            </span>
          </label>
        </div>

        <div className="modal-foot">
          <button type="button" className="apple-btn ghost danger-trash-btn" onClick={onDelete}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <TrashIcon /> Eliminar proyecto
            </span>
          </button>
          <div className="row-actions">
            <button type="button" className="apple-btn ghost" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="apple-btn primary"
              onClick={() => {
                onSave({
                  ...project,
                  title: title.trim() || project.title,
                  artist: artist.trim() || project.artist,
                  visibility,
                  zone,
                  description,
                  coverUrl,
                  visualsBy: visualsBy ? "2kolorstudio" : undefined,
                });
              }}
            >
              Guardar Cambios
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ==================== COMPONENTE: MODAL EDITAR PERFIL ==================== */
function EditProfileModal({
  profile,
  googleConnected,
  userEmail,
  onOpenAuth,
  onClose,
  onSave,
}: {
  profile: ArtistProfile;
  googleConnected?: boolean;
  userEmail?: string;
  onOpenAuth?: () => void;
  onClose: () => void;
  onSave: (p: ArtistProfile) => Promise<{ success: boolean; error?: string }>;
}) {
  const [name, setName] = useState(profile.name);
  const [handle, setHandle] = useState(profile.handle);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl || "");
  const [accountType, setAccountType] = useState<"artista" | "oyente">(profile.accountType || "artista");
  const [role, setRole] = useState(profile.role);
  const [zone, setZone] = useState(profile.zone);
  const [bio, setBio] = useState(profile.bio);
  const [color, setColor] = useState(profile.color);
  const [stickersText, setStickersText] = useState(profile.stickers.join(" "));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg("");
    const res = await onSave({
      ...profile,
      name,
      handle: handle.startsWith("@") ? handle : `@${handle}`,
      avatarUrl: avatarUrl.trim() || undefined,
      accountType,
      role,
      zone,
      bio,
      color,
      stickers: stickersText
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setSaving(false);
    if (!res.success && res.error) {
      setErrorMsg(res.error);
    }
  };

  return (
    <motion.div
      className="apple-modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="apple-modal-card"
        initial={{ scale: 0.94, y: 16 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="mono-tag">PERFIL // EL TABLERO.</span>
            <h3>Editar identidad del artista</h3>
          </div>
          <button type="button" className="apple-btn ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>

        {errorMsg && (
          <div style={{ padding: "8px 12px", background: "rgba(225,29,72,0.14)", color: "#f43f5e", border: "1px solid rgba(225,29,72,0.3)", borderRadius: 8, fontSize: "0.82rem", marginBottom: 14 }}>
            {errorMsg}
          </div>
        )}

        <div className="modal-form-grid">
          {/* FOTO DE PERFIL */}
          <div className="modal-field full profile-avatar-edit-field">
            <span>FOTO DE PERFIL</span>
            <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 6 }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "50%",
                  background: color,
                  overflow: "hidden",
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                  border: "2px solid var(--line-strong)",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                }}
              >
                {avatarUrl ? (
                  <img decoding="async"
                    src={avatarUrl}
                    alt={name}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <span style={{ fontSize: "1.4rem", fontWeight: 700, color: "#ffffff" }}>
                    {name.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                <label className="apple-btn ghost" style={{ cursor: "pointer", alignSelf: "flex-start", fontSize: "0.78rem" }}>
                  <span>Elegir imagen de tu dispositivo</span>
                  <input
                    type="file"
                    accept="image/*,.png,.jpg,.jpeg,.webp,.gif"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        // se achica ya (máx. 512 px): una foto de cámara entera pesa varios MB
                        void compressImageBlobToDataUrl(file, 512, 0.85).then((small) => {
                          if (small) {
                            setAvatarUrl(small);
                            return;
                          }
                          const reader = new FileReader();
                          reader.onload = () => {
                            if (typeof reader.result === "string") setAvatarUrl(reader.result);
                          };
                          reader.readAsDataURL(file);
                        });
                      }
                    }}
                  />
                </label>
                <input
                  type="url"
                  placeholder="O pegá el enlace a tu foto..."
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  style={{ fontSize: "0.8rem", padding: "6px 10px" }}
                />
              </div>
            </div>
          </div>

          {/* TIPO DE CUENTA: ARTISTA / OYENTE */}
          <div className="modal-field full">
            <span>TIPO DE CUENTA EN EL TABLERO.</span>
            <div className="seg-pills" style={{ marginTop: 6 }}>
              <button
                type="button"
                className={accountType === "artista" ? "on" : ""}
                onClick={() => setAccountType("artista")}
              >
                🎙️ Artista / Productor
              </button>
              <button
                type="button"
                className={accountType === "oyente" ? "on" : ""}
                onClick={() => setAccountType("oyente")}
              >
                🎧 Oyente (Coleccionar &amp; Escuchar)
              </button>
            </div>
            <small style={{ color: "var(--ink-secondary)", fontSize: "0.68rem", marginTop: 4, display: "block" }}>
              {accountType === "oyente"
                ? "Como oyente, tu biblioteca se enfoca exclusivamente en tus proyectos guardados."
                : "Como artista o productor, podés crear proyectos 3D, subir tracks WAV/MP3 y canvas."}
            </small>
          </div>

          <label className="modal-field">
            <span>NOMBRE ARTÍSTICO</span>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="modal-field">
            <span>USUARIO (@HANDLE ÚNICO)</span>
            <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@tu_handle" />
            <small style={{ color: "var(--ink-secondary)", fontSize: "0.68rem", marginTop: 3 }}>
              Único e irrepetible: solo vos podés usarlo en El tablero.
            </small>
          </label>
          <label className="modal-field">
            <span>ROL</span>
            <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="ej. Rapero · Artista" />
          </label>
          <label className="modal-field">
            <span>ZONA / DEPARTAMENTO</span>
            <input value={zone} onChange={(e) => setZone(e.target.value)} />
          </label>
          <label className="modal-field">
            <span>COLOR DE AVATAR</span>
            <div className="color-dots">
              {["#111111", "#e11d48", "#1d4ed8", "#0f766e", "#ca8a04", "#7e22ce"].map((c) => (
                <button
                  key={c}
                  type="button"
                  style={{ background: c }}
                  className={color === c ? "on" : ""}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
          </label>
          <label className="modal-field full">
            <span>BIO / MANIFIESTO</span>
            <input value={bio} onChange={(e) => setBio(e.target.value)} />
          </label>
          <label className="modal-field full">
            <span>STICKERS / INSIGNIAS (SEPARADOS POR ESPACIO)</span>
            <input value={stickersText} onChange={(e) => setStickersText(e.target.value)} />
          </label>

          {/* SECCIÓN CUENTA / GOOGLE SIGN-IN */}
          <div className="modal-field full profile-auth-integrated-card">
            <span>CUENTA &amp; SINCRONIZACIÓN EN LA NUBE</span>
            <div className="profile-auth-integrated-content">
              <div className="profile-auth-integrated-info">
                <b>
                  {googleConnected ? (userEmail || "Conectado con Google") : "Cuenta no vinculada"}
                </b>
                <small>
                  {googleConnected
                    ? "Tus canciones y proyectos se respaldan automáticamente en la nube de El tablero."
                    : "Vinculá tu cuenta para sincronizar tus proyectos entre todos tus dispositivos."}
                </small>
              </div>
              {onOpenAuth && (
                <button
                  type="button"
                  className="apple-btn ghost profile-auth-integrated-btn"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                >
                  {googleConnected ? "Administrar Cuenta" : "Cuenta / Google Sign-In"}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="modal-foot">
          <button type="button" className="apple-btn ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button
            type="button"
            className="apple-btn primary"
            disabled={saving}
            onClick={handleSave}
          >
            {saving ? "Guardando en servidor..." : "Guardar Perfil"}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ==================== COMPONENTE: MODAL LOGIN / REGISTER CON GOOGLE (FACTOR AUTH INVITACIÓN) ==================== */
function GoogleAuthModal({
  profile,
  connected,
  onClose,
  onSaveProfile,
  onSignOut,
}: {
  profile: ArtistProfile;
  connected: boolean;
  onClose: () => void;
  onSaveProfile: (updated: { name: string; handle: string; email?: string }) => Promise<{ success: boolean; error?: string }>;
  onSignOut: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [email] = useState(profile.email || "");
  const [name, setName] = useState(profile.name);
  const [handle, setHandle] = useState(profile.handle);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [msgType, setMsgType] = useState<"info" | "error" | "success">("info");

  // Factor Auth: invitación obligatoria para nuevos registros
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [verifiedInvite, setVerifiedInvite] = useState<{
    code: string;
    creatorHandle?: string;
  } | null>(null);
  const [checkingInvite, setCheckingInvite] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [existingUserMode, setExistingUserMode] = useState(false);

  useEffect(() => {
    if (connected) return;
    const pending = getPendingInviteCode();
    if (pending) {
      setInviteCodeInput(pending);
      void validateInviteCode(pending).then((res) => {
        if (res.valid) {
          setVerifiedInvite({ code: pending, creatorHandle: res.creatorHandle });
        }
      });
    }
  }, [connected]);

  const handleVerifyCode = async () => {
    if (!inviteCodeInput.trim()) {
      setInviteError("Ingresá un código de invitación.");
      return;
    }
    setCheckingInvite(true);
    setInviteError("");
    sfx.tap();
    const res = await validateInviteCode(inviteCodeInput);
    setCheckingInvite(false);
    if (res.valid) {
      setVerifiedInvite({ code: extractInviteCode(inviteCodeInput), creatorHandle: res.creatorHandle });
      setPendingInviteCode(extractInviteCode(inviteCodeInput));
      sfx.drop();
    } else {
      setInviteError(res.error || "Código inválido o ya utilizado.");
    }
  };

  const handleOAuthGoogle = async () => {
    if (!connected && !verifiedInvite && !existingUserMode) {
      setInviteError("Ingresá y validá tu pase de invitación para suscribirte.");
      return;
    }

    setLoading(true);
    setMsg("Conectando con Google...");
    setMsgType("info");
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: typeof window !== "undefined" ? `${window.location.origin}/` : undefined,
        },
      });
      if (data?.url && typeof window !== "undefined") {
        window.location.assign(data.url);
        return;
      }
      if (error) {
        setMsg(`Error de Google: ${error.message}`);
        setMsgType("error");
      }
    } catch (err: any) {
      setMsg(`Fallo de conexión: ${err?.message || err}`);
      setMsgType("error");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAccount = async () => {
    setLoading(true);
    setMsg("");
    const res = await onSaveProfile({ name, handle, email });
    setLoading(false);
    if (res.success) {
      setMsg("¡Perfil y @handle guardados en El tablero. con éxito!");
      setMsgType("success");
      sfx.drop();
    } else {
      setMsg(res.error || "No se pudo guardar el handle.");
      setMsgType("error");
    }
  };

  return (
    <motion.div
      className="apple-modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="apple-modal-card narrow"
        initial={{ scale: 0.94, y: 16 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="mono-tag">
              {connected ? "AJUSTES" : "SUSCRIPCIÓN"}
            </span>
            <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {!connected && <GoogleCircleIcon size={22} />}
              {connected ? "Ajustes de cuenta" : "Suscribirme a El tablero."}
            </h3>
          </div>
          <button type="button" className="apple-btn ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>

        {connected ? (
          <div className="google-session-card">
            <div className="google-session-head">
              <GoogleCircleIcon size={30} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <b style={{ fontSize: "0.92rem", wordBreak: "break-all" }}>{profile.email || email}</b>
                  <span className="google-verified-tag">Verificado ✓</span>
                </div>
                <small style={{ color: "var(--ink-muted)", fontSize: "0.74rem" }}>Cuenta de Google conectada</small>
              </div>
            </div>
          </div>
        ) : null}

        {/* Factor Auth Gate: Invitación obligatoria para nuevos registros */}
        {!connected && (
          <>
            {verifiedInvite ? (
              <div
                style={{
                  padding: "11px 14px",
                  borderRadius: 12,
                  fontSize: "0.82rem",
                  marginBottom: 16,
                  border: "1px solid rgba(34,197,94,0.35)",
                  background: "rgba(34,197,94,0.08)",
                  color: "#16a34a",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <div>
                  <b>✓ Pase VIP de invitación verificado</b>
                  <div style={{ fontSize: "0.74rem", opacity: 0.85, marginTop: 2 }}>
                    Invitado por {verifiedInvite.creatorHandle || "@quetablero"} · Código: {verifiedInvite.code}
                  </div>
                </div>
                <span style={{ fontSize: "1.1rem" }}>🎟️</span>
              </div>
            ) : existingUserMode ? (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: 12,
                  fontSize: "0.82rem",
                  marginBottom: 16,
                  border: "1px solid var(--line)",
                  background: "var(--surface-secondary, rgba(0,0,0,0.02))",
                  color: "var(--ink)",
                }}
              >
                <div style={{ fontWeight: 600 }}>Miembros existentes</div>
                <div style={{ fontSize: "0.74rem", color: "var(--ink-secondary)", marginTop: 2, marginBottom: 8 }}>
                  Si ya tenías cuenta creada en El tablero., ingresá directo con tu cuenta de Google.
                </div>
                <button
                  type="button"
                  onClick={() => setExistingUserMode(false)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--ink-secondary)",
                    fontSize: "0.76rem",
                    cursor: "pointer",
                    padding: 0,
                    textDecoration: "underline",
                  }}
                >
                  ← ¿Sos nuevo? Ingresar con código de invitación
                </button>
              </div>
            ) : (
              <div className="auth-invite-gate-box">
                <span style={{ fontWeight: 600, color: "var(--ink)" }}>
                  Suscripción por invitación
                </span>
                <span>
                  Es gratis. Solo necesitás un pase de alguien que ya está suscrito.
                </span>
                <div className="auth-invite-input-row">
                  <input
                    placeholder="Código (ej. board-k9x2m)"
                    value={inviteCodeInput}
                    onChange={(e) => {
                      setInviteCodeInput(e.target.value);
                      setInviteError("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleVerifyCode();
                    }}
                  />
                  <button
                    type="button"
                    className="apple-btn primary compact"
                    disabled={checkingInvite}
                    onClick={handleVerifyCode}
                  >
                    {checkingInvite ? "..." : "Verificar"}
                  </button>
                </div>
                {inviteError && (
                  <div style={{ color: "#e11d48", fontSize: "0.76rem", marginTop: 2 }}>
                    {inviteError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setExistingUserMode(true);
                    setInviteError("");
                  }}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--ink-secondary)",
                    fontSize: "0.76rem",
                    cursor: "pointer",
                    padding: 0,
                    textAlign: "left",
                    textDecoration: "underline",
                    marginTop: 4,
                  }}
                >
                  ¿Ya estás suscrito? Entrar directo
                </button>
              </div>
            )}
          </>
        )}

        {msg && (
          <div
            style={{
              padding: "9px 13px",
              borderRadius: 8,
              fontSize: "0.82rem",
              marginBottom: 14,
              border: "1px solid",
              background: msgType === "error" ? "rgba(225,29,72,0.1)" : msgType === "success" ? "rgba(34,197,94,0.1)" : "rgba(255,255,255,0.06)",
              color: msgType === "error" ? "#e11d48" : msgType === "success" ? "#16a34a" : "var(--ink)",
              borderColor: msgType === "error" ? "rgba(225,29,72,0.3)" : msgType === "success" ? "rgba(34,197,94,0.3)" : "var(--line)",
            }}
          >
            {msg}
          </div>
        )}

        <div className="modal-form-grid single-col">
          <label className="modal-field">
            <span>NOMBRE DE ARTISTA</span>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="modal-field">
            <span>@HANDLE ÚNICO EN EL TABLERO.</span>
            <input
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@tu_handle"
            />
          </label>
          {connected && profile.id && <DmPolicyField meId={profile.id} />}
          {connected && profile.id && <PlayCountsField meId={profile.id} />}
          <AudioQualityField />
          {connected && (
            <button
              type="button"
              className="report-problem-btn"
              onClick={async () => {
                const what = window.prompt("Contanos qué pasó (qué tocaste, qué esperabas y qué hizo la app):");
                if (!what || !what.trim()) return;
                await logClientError("report", what.trim());
                window.alert("¡Gracias! Ya le llegó a @poyo.");
              }}
            >
              Reportar un problema
            </button>
          )}
        </div>

        <div className="google-auth-actions" style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
          {connected ? (
            <>
              <button
                type="button"
                className="apple-btn primary"
                disabled={loading}
                onClick={handleSaveAccount}
                style={{ justifyContent: "center" }}
              >
                {loading ? "Guardando en servidor..." : "Guardar @handle y nombre"}
              </button>
              <button
                type="button"
                className="apple-btn ghost"
                onClick={onSignOut}
                style={{ justifyContent: "center", marginTop: 4 }}
              >
                Cerrar sesión
              </button>
              <div className="account-danger-zone">
                {!confirmDelete ? (
                  <button type="button" className="account-delete-link" onClick={() => setConfirmDelete(true)}>
                    Borrar cuenta
                  </button>
                ) : (
                  <>
                    <p>
                      Se borran tu perfil, tus proyectos, tracks y canvas. No se puede deshacer. Escribí <b>BORRAR</b> para
                      confirmar.
                    </p>
                    <input
                      value={deleteText}
                      onChange={(e) => setDeleteText(e.target.value)}
                      placeholder="BORRAR"
                      autoCapitalize="characters"
                    />
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="apple-btn ghost"
                        style={{ flex: 1, justifyContent: "center" }}
                        onClick={() => {
                          setConfirmDelete(false);
                          setDeleteText("");
                        }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="apple-btn account-delete-btn"
                        style={{ flex: 1, justifyContent: "center" }}
                        disabled={deleteText.trim().toUpperCase() !== "BORRAR" || loading}
                        onClick={async () => {
                          setLoading(true);
                          const { error } = await supabase.rpc("delete_my_account");
                          setLoading(false);
                          if (error) {
                            setMsg(
                              /could not find|does not exist|schema cache/i.test(error.message)
                                ? "Borrar cuenta necesita la actualización del servidor (migración pendiente)."
                                : `No se pudo borrar la cuenta: ${error.message}`
                            );
                            setMsgType("error");
                            return;
                          }
                          try {
                            localStorage.removeItem("eltablero_fast_snapshot_v3");
                          } catch {}
                          onSignOut();
                        }}
                      >
                        {loading ? "Borrando…" : "Borrar mi cuenta"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <button
              type="button"
              className="google-oauth-btn"
              disabled={loading || (!verifiedInvite && !existingUserMode)}
              onClick={handleOAuthGoogle}
              style={{
                opacity: !verifiedInvite && !existingUserMode ? 0.45 : 1,
                cursor: !verifiedInvite && !existingUserMode ? "not-allowed" : "pointer",
              }}
            >
              <GoogleCircleIcon size={20} />
              <span>
                {loading
                  ? "Conectando..."
                  : !verifiedInvite && !existingUserMode
                  ? "Validá tu invitación para continuar"
                  : "Ingresar con Google"}
              </span>
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ==================== COMPONENTE: MODAL INVITACIÓN AL EP / PROYECTO (ESTILO [untitled]) ==================== */
function InviteProjectModal({
  project,
  track,
  isOwner,
  canShareEdit,
  onCollaboratorsChanged,
  onToggleVisibility,
  onCopiedLink,
  onClose,
  onShareDm,
}: {
  /** Mandar el track por mensaje directo */
  onShareDm?: () => void;
  project: Project;
  /** Si viene, el link es SOLO para este track */
  track?: Track;
  isOwner: boolean;
  canShareEdit: boolean;
  onCollaboratorsChanged?: () => void;
  onToggleVisibility: (nextVisibility: ProjectVisibility) => void;
  onCopiedLink: (projectId: string) => void;
  onClose: () => void;
}) {
  const [copiedRole, setCopiedRole] = useState<ProjectInviteRole | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://eltablero.blog";
  const legacyUrl = (role: ProjectInviteRole) =>
    `${origin}/project/${project.id}?invite=${makeProjectInviteToken(project.id, role)}`;
  // Links del servidor (token aleatorio, revocable). Mientras cargan / si el servidor no tiene la migración: links viejos
  const [links, setLinks] = useState<{ listen: string; edit: string } | null>(null);
  const [linkError, setLinkError] = useState("");
  useEffect(() => {
    let alive = true;
    (async () => {
      const listenTok = await createProjectShareToken(project.id, track?.id || null, "listen");
      const editTok = canShareEdit ? await createProjectShareToken(project.id, track?.id || null, "edit") : null;
      if (!alive) return;
      if (listenTok === "missing" || editTok === "missing") {
        if (track) setLinkError("Compartir un solo track necesita la actualización del servidor (migración pendiente).");
        setLinks({ listen: legacyUrl("listen"), edit: legacyUrl("edit") });
        return;
      }
      if (!listenTok) {
        setLinkError("No se pudo generar el link. Probá de nuevo en un rato.");
        return;
      }
      const mk = (tok: string | null) => (tok ? `${origin}/project/${project.id}?invite=${tok}` : "");
      setLinks({ listen: mk(listenTok), edit: mk(editTok) });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, track?.id, canShareEdit]);
  // Colaboradores (solo el dueño, solo a nivel proyecto)
  const [collabs, setCollabs] = useState<ProjectCollaborator[] | null>(null);
  const [collabHandle, setCollabHandle] = useState("");
  const [collabRole, setCollabRole] = useState<"coautor" | "edit" | "listen">("coautor");
  const [collabMsg, setCollabMsg] = useState("");
  const [collabBusy, setCollabBusy] = useState(false);
  useEffect(() => {
    if (track || !isOwner) return;
    void listProjectCollaborators(project.id).then(setCollabs);
  }, [project.id, track, isOwner]);
  const addCollab = async () => {
    const h = collabHandle.trim();
    if (!h) return;
    setCollabBusy(true);
    setCollabMsg("");
    const res = await addProjectCollaborator(
      project.id,
      h,
      collabRole === "listen" ? "listen" : "edit",
      collabRole === "coautor"
    );
    setCollabBusy(false);
    if (!res.ok) {
      setCollabMsg(res.error);
      return;
    }
    sfx.drop();
    setCollabHandle("");
    setCollabs(await listProjectCollaborators(project.id));
    onCollaboratorsChanged?.();
  };
  const listenUrl = links?.listen || "";
  const editUrl = links?.edit || "";
  const scope = track ? "track" : project.type;

  const copyInvite = (role: ProjectInviteRole, url: string) => {
    sfx.tick();
    setCopiedRole(role);
    onCopiedLink(project.id);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    window.setTimeout(() => {
      setCopiedRole((prev) => (prev === role ? null : prev));
    }, 2800);
  };

  return (
    <motion.div
      className="apple-modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="apple-modal-card invite-project-modal-card"
        initial={{ scale: 0.94, y: 16 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="mono-tag">{track ? "COMPARTIR TRACK" : "INVITACIÓN PRIVADA"} // EL TABLERO.</span>
            <h3>{track ? `Compartir "${track.title}"` : `Invitación al ${project.type}`}</h3>
          </div>
          <button type="button" className="apple-btn ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>

        <div className="invite-project-summary">
          {project.coverUrl ? (
            <img decoding="async" src={project.coverUrl} alt={project.title} className="invite-project-cover" />
          ) : (
            <div className="invite-project-cover fallback">
              <DiscIcon size={26} />
            </div>
          )}
          <div className="invite-project-meta">
            <b>{track ? track.title : project.title}</b>
            <span>
              {track
                ? `${track.artist} · de ${project.title}`
                : `${project.artist} · ${project.tracks.length} ${project.tracks.length === 1 ? "track" : "tracks"}`}
            </span>
          </div>
          <div className={`invite-privacy-badge ${project.visibility === "public" ? "public" : "private"}`}>
            <VisibilityIcon v={project.visibility} /> {VISIBILITY_LABEL[(project.visibility as ProjectVisibility) || "private"]}
          </div>
        </div>

        {onShareDm && (
          <button type="button" className="apple-btn primary invite-dm-btn" onClick={onShareDm}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
            Mandar por mensaje
          </button>
        )}

        {linkError && <p className="invite-link-error">{linkError}</p>}

        {isOwner && !track && (
          <div className="invite-visibility-bar">
            <div className="invite-visibility-copy">
              <b>Visibilidad del {project.type}</b>
              <small>{VISIBILITY_HINT[(project.visibility as ProjectVisibility) || "private"]}</small>
            </div>
            <VisibilityPills value={project.visibility} onChange={(v) => onToggleVisibility(v)} />
          </div>
        )}

        {isOwner && !track && (
          <div className="collab-section">
            <div className="collab-head">
              <b>Colaboradores</b>
              <small>Sumá a otro usuario por su @. Como coautor, el proyecto queda a nombre de los dos y le aparece en su perfil.</small>
            </div>
            <div className="collab-add-row">
              <input
                value={collabHandle}
                onChange={(e) => setCollabHandle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void addCollab();
                }}
                placeholder="@usuario"
                autoCapitalize="none"
                autoCorrect="off"
              />
              <select value={collabRole} onChange={(e) => setCollabRole(e.target.value as "coautor" | "edit" | "listen")}>
                <option value="coautor">Coautor</option>
                <option value="edit">Puede editar</option>
                <option value="listen">Solo escuchar</option>
              </select>
              <button type="button" className="pf-btn primary" disabled={collabBusy || !collabHandle.trim()} onClick={() => void addCollab()}>
                {collabBusy ? "…" : "Sumar"}
              </button>
            </div>
            {collabMsg && <p className="collab-msg">{collabMsg}</p>}
            {collabs && collabs.length > 0 && (
              <ul className="collab-list">
                {collabs.map((c) => (
                  <li key={c.userId}>
                    <span className="collab-avatar">
                      {c.avatarUrl ? <img decoding="async" src={c.avatarUrl} alt="" /> : (c.name || c.handle).charAt(0).toUpperCase()}
                    </span>
                    <span className="collab-name">
                      <b>{c.name}</b> <em>{c.handle}</em>
                    </span>
                    <span className="collab-role">
                      {c.isCoauthor ? "Coautor" : c.role === "edit" ? "Puede editar" : "Solo escuchar"}
                    </span>
                    <button
                      type="button"
                      className="row-icon-btn"
                      aria-label={`Sacar a ${c.handle}`}
                      onClick={async () => {
                        if (await removeProjectCollaborator(project.id, c.userId)) {
                          setCollabs((prev) => (prev || []).filter((x) => x.userId !== c.userId));
                          onCollaboratorsChanged?.();
                        }
                      }}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="invite-links-stack">
          {/* OPCIÓN 1: SOLO ESCUCHAR */}
          <div className="invite-option-card listen">
            <div className="invite-option-top">
              <span className="invite-role-tag listen">SOLO LECTURA · ESCUCHA</span>
              <h4>🎧 Solo escuchar</h4>
              <p>
                {track
                  ? "Quien abra este link puede escuchar SOLO este track (aunque el proyecto sea privado). No puede descargarlo ni modificar nada."
                  : `Quien abra este link de invitación al ${project.type} puede ver y escuchar el proyecto privado y guardarlo en su biblioteca. No puede descargar los tracks ni modificar nada.`}
              </p>
            </div>
            <div className="invite-url-row">
              <input
                type="text"
                readOnly
                value={listenUrl || "Generando link…"}
                onClick={(e) => e.currentTarget.select()}
                className="invite-url-input"
              />
              <button
                type="button"
                disabled={!listenUrl}
                className={`apple-btn primary invite-copy-btn ${copiedRole === "listen" ? "copied" : ""}`}
                onClick={() => copyInvite("listen", listenUrl)}
              >
                {copiedRole === "listen" ? "✓ Link copiado" : "Copiar link · Solo escuchar"}
              </button>
            </div>
          </div>

          {/* OPCIÓN 2: PERMITIR EDITAR EL PROYECTO */}
          {canShareEdit && (!track || !linkError) && (
            <div className="invite-option-card edit">
              <div className="invite-option-top">
                <span className="invite-role-tag edit">COLABORADOR · PERMISO DE EDICIÓN</span>
                <h4>✏️ {track ? "Permitir editar este track" : "Permitir editar el proyecto"}</h4>
                <p>
                  {track
                    ? "Quien abra este link puede editar y descargar SOLO este track (nombre, feat, prod, Key y BPM). No ve ni toca el resto del proyecto."
                    : `Quien abra este link entra con permisos para editar el ${scope}: puede subir tracks nuevos, editar Key y BPM, cambiar el Artwork o el Canvas, editar la info del proyecto y descargar los tracks.`}
                </p>
              </div>
              <div className="invite-url-row">
                <input
                  type="text"
                  readOnly
                  value={editUrl || "Generando link…"}
                  onClick={(e) => e.currentTarget.select()}
                  className="invite-url-input"
                />
                <button
                  type="button"
                  disabled={!editUrl}
                  className={`apple-btn ghost invite-copy-btn edit-btn ${copiedRole === "edit" ? "copied" : ""}`}
                  onClick={() => copyInvite("edit", editUrl)}
                >
                  {copiedRole === "edit" ? "✓ Link de edición copiado" : "Copiar link · Permitir editar"}
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

