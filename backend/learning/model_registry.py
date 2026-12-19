"""
Model Registry and Version Management

Track versions for intelligent components to enable:
- Version tracing for decisions
- Rollback to previous versions
- Evaluation of algorithm changes
"""

from datetime import datetime, timezone
from typing import Dict, Any, Optional, List
from dataclasses import dataclass, field
from enum import Enum


class ComponentType(Enum):
    """Types of components that can be versioned."""
    RL_POLICY = "rl_policy"
    RL_STATE_ENCODER = "rl_state_encoder"
    RL_REWARD_FUNCTION = "rl_reward_function"
    RAG_EMBEDDING_MODEL = "rag_embedding_model"
    RAG_RETRIEVAL_CONFIG = "rag_retrieval_config"
    TUTOR_MODEL = "tutor_model"
    TUTOR_PROMPT_TEMPLATE = "tutor_prompt_template"
    MASTERY_ALGORITHM = "mastery_algorithm"
    RECOMMENDATION_ALGORITHM = "recommendation_algorithm"


class VersionStatus(Enum):
    """Status of a version."""
    DRAFT = "draft"
    ACTIVE = "active"
    DEPRECATED = "deprecated"
    ROLLED_BACK = "rolled_back"


@dataclass
class ModelVersion:
    """A version of an intelligent component."""
    component: ComponentType
    version_id: str
    version: str  # Semantic version like "1.0.0"
    configuration: Dict[str, Any]
    created_at: datetime
    status: VersionStatus
    evaluation_metrics: Optional[Dict[str, float]] = None
    deployed_at: Optional[datetime] = None
    description: Optional[str] = None
    creator: Optional[str] = None
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary."""
        return {
            "component": self.component.value,
            "version_id": self.version_id,
            "version": self.version,
            "configuration": self.configuration,
            "created_at": self.created_at.isoformat(),
            "status": self.status.value,
            "evaluation_metrics": self.evaluation_metrics,
            "deployed_at": self.deployed_at.isoformat() if self.deployed_at else None,
            "description": self.description,
            "creator": self.creator,
        }


class ModelRegistry:
    """
    Registry for model and algorithm versions.
    
    Stores versions in memory. In production, this would use a database.
    """
    
    def __init__(self):
        self._versions: Dict[str, List[ModelVersion]] = {}  # component -> list of versions
        self._active_versions: Dict[ComponentType, str] = {}  # component -> active version_id
    
    def register_version(
        self,
        component: ComponentType,
        version: str,
        configuration: Dict[str, Any],
        description: Optional[str] = None,
        creator: Optional[str] = None,
        make_active: bool = False,
    ) -> ModelVersion:
        """Register a new version of a component."""
        version_id = f"{component.value}_{version}_{datetime.now().strftime('%Y%m%d%H%M%S')}"
        
        model_version = ModelVersion(
            component=component,
            version_id=version_id,
            version=version,
            configuration=configuration,
            created_at=datetime.now(timezone.utc),
            status=VersionStatus.DRAFT,
            description=description,
            creator=creator,
        )
        
        if component not in self._versions:
            self._versions[component] = []
        
        self._versions[component].append(model_version)
        
        if make_active:
            self.activate_version(component, version_id)
        
        return model_version
    
    def activate_version(self, component: ComponentType, version_id: str) -> bool:
        """Activate a specific version of a component."""
        if component not in self._versions:
            return False
        
        # Find the version
        target_version = None
        for v in self._versions[component]:
            if v.version_id == version_id:
                target_version = v
                break
        
        if not target_version:
            return False
        
        # Deactivate current active version
        current_active_id = self._active_versions.get(component)
        if current_active_id:
            for v in self._versions[component]:
                if v.version_id == current_active_id:
                    v.status = VersionStatus.DEPRECATED
        
        # Activate new version
        target_version.status = VersionStatus.ACTIVE
        target_version.deployed_at = datetime.now(timezone.utc)
        self._active_versions[component] = version_id
        
        return True
    
    def get_active_version(self, component: ComponentType) -> Optional[ModelVersion]:
        """Get the currently active version of a component."""
        active_id = self._active_versions.get(component)
        if not active_id:
            return None
        
        for v in self._versions.get(component, []):
            if v.version_id == active_id:
                return v
        
        return None
    
    def get_version(self, component: ComponentType, version_id: str) -> Optional[ModelVersion]:
        """Get a specific version."""
        for v in self._versions.get(component, []):
            if v.version_id == version_id:
                return v
        return None
    
    def list_versions(self, component: ComponentType) -> List[ModelVersion]:
        """List all versions of a component."""
        return self._versions.get(component, [])
    
    def record_evaluation_metrics(
        self,
        component: ComponentType,
        version_id: str,
        metrics: Dict[str, float],
    ) -> bool:
        """Record evaluation metrics for a version."""
        version = self.get_version(component, version_id)
        if not version:
            return False
        
        version.evaluation_metrics = metrics
        return True


# Singleton registry
_registry = ModelRegistry()


def get_registry() -> ModelRegistry:
    """Get the singleton registry instance."""
    return _registry


# Initialize with current versions
def initialize_default_versions():
    """Initialize the registry with current component versions."""
    registry = get_registry()
    
    # Current RL policy
    registry.register_version(
        ComponentType.RL_POLICY,
        "1.0.0",
        {
            "alpha": 0.15,
            "gamma": 0.85,
            "epsilon_start": 0.30,
            "epsilon_min": 0.05,
            "epsilon_decay": 0.995,
            "actions": ["increase_difficulty", "decrease_difficulty", "same_difficulty", "recommend_revision", "give_reinforcement"],
        },
        description="Original Q-learning policy with personalized parameters",
        make_active=True,
    )
    
    # Current state encoder
    registry.register_version(
        ComponentType.RL_STATE_ENCODER,
        "2.0.0",
        {
            "features": ["accuracy", "mastery", "difficulty", "momentum", "frustration", "familiarity"],
            "state_space_size": 324,
        },
        description="Memory-aware state encoder with 6 features",
        make_active=True,
    )
    
    # Current reward function
    registry.register_version(
        ComponentType.RL_REWARD_FUNCTION,
        "1.0.0",
        {
            "components": ["correctness", "speed", "streak", "confidence", "hints", "mastery_delta", "retention", "frustration"],
            "weights": {
                "w_learning_gain": 0.12,
                "w_retention": 0.35,
                "w_frustration": 0.30,
            },
        },
        description="Memory-aware reward with learning gain, retention, and frustration terms",
        make_active=True,
    )
    
    # RAG retrieval
    registry.register_version(
        ComponentType.RAG_RETRIEVAL_CONFIG,
        "1.0.0",
        {
            "method": "tfidf",
            "chunk_size": 800,
            "chunk_overlap": 120,
            "top_k": 4,
        },
        description="TF-IDF retrieval with 800-char chunks",
        make_active=True,
    )


# Initialize on import
initialize_default_versions()
