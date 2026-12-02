"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Group = void 0;
const typeorm_1 = require("typeorm");
const Veracode_1 = require("../model/Veracode");
const metadata_entity_1 = require("./metadata.entity");
const user_entity_1 = require("./user.entity");
const host_entity_1 = require("./host.entity");
let Group = class Group extends metadata_entity_1.Metadata {
};
exports.Group = Group;
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ name: 'group_id' }),
    __metadata("design:type", Number)
], Group.prototype, "groupId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'name' }),
    __metadata("design:type", String)
], Group.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'web_url' }),
    __metadata("design:type", String)
], Group.prototype, "webUrl", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'visibility' }),
    __metadata("design:type", String)
], Group.prototype, "visibility", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'wiki_access_level' }),
    __metadata("design:type", String)
], Group.prototype, "wikiAccessLevel", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'project_creation_level' }),
    __metadata("design:type", String)
], Group.prototype, "projectCreationLevel", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'organization_id' }),
    __metadata("design:type", Number)
], Group.prototype, "organizationId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'status_message' }),
    __metadata("design:type", String)
], Group.prototype, "statusMessage", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'enum', enum: Veracode_1.Status, default: Veracode_1.Status.NULL }),
    __metadata("design:type", String)
], Group.prototype, "installationStatus", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'path', nullable: true }),
    __metadata("design:type", String)
], Group.prototype, "path", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'veracode_project_id', nullable: true }),
    __metadata("design:type", Number)
], Group.prototype, "veracodeProjectId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'webhook_id', nullable: true }),
    __metadata("design:type", Number)
], Group.prototype, "webhookId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'installation_id', nullable: false }),
    __metadata("design:type", String)
], Group.prototype, "installationId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'veracode_organization_id', nullable: false }),
    __metadata("design:type", String)
], Group.prototype, "veracodeOrganizationId", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => user_entity_1.User, user => user.groups, { onDelete: 'CASCADE' }),
    (0, typeorm_1.JoinColumn)({ name: 'user_db_id', referencedColumnName: 'id' }),
    __metadata("design:type", user_entity_1.User)
], Group.prototype, "user", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => host_entity_1.Host, host => host.groups, { onDelete: 'CASCADE', nullable: true }),
    (0, typeorm_1.JoinColumn)({ name: 'host_id', referencedColumnName: 'id' }),
    __metadata("design:type", Object)
], Group.prototype, "host", void 0);
exports.Group = Group = __decorate([
    (0, typeorm_1.Entity)('groups')
], Group);
