from pydantic import BaseModel, ConfigDict, Field


class NodeInfoSoftware(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    name: str = Field(default="built")
    version: str = Field(...)


class NodeInfoUsage(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    users: dict[str, int] = Field(...)
    localPosts: int = Field(...)


class NodeInfoResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    version: str = Field(default="2.1")
    software: NodeInfoSoftware = Field(...)
    protocols: list[str] = Field(default_factory=lambda: ["activitypub"])
    usage: NodeInfoUsage = Field(...)
    openRegistrations: bool = Field(...)
