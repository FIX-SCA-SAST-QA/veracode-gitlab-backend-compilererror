import {
    Column,
    Entity,
    Index,
    OneToMany
} from 'typeorm';
import {Metadata} from './metadata.entity';
import {User} from './user.entity';
import {Group} from './group.entity';

@Entity('host')
export class Host extends Metadata {
    @Column({name: 'name', nullable: false})
    name!: string;

    @Index()
    @Column({name: 'veracode_organization_id', nullable: false})
    veracodeOrganizationId!: string;

    @Column({name: 'region', nullable: false})
    region!: string;

    @Column({name: 'version', nullable: true})
    version?: string;

    @Column({name: 'api_url', nullable: false})
    apiUrl!: string;

    @Index()
    @Column({name: 'installation_id', nullable: false})
    installationId!: string;

    @OneToMany(() => Group, group => group.host)
    groups?: Group[];

    @OneToMany(() => User, user => user.host)
    users?: User[];
}
